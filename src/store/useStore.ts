import { create } from 'zustand';
import { PDFFile, PDFFolder, Note, ChatMessage, Flashcard, QuizQuestion, AppSettings, ViewMode, TabType } from '../types';
import { StorageService } from '../services/storage';
import * as ai from '../services/ai';
import { extractText } from '../services/pdf';
import { initServer, onAuthChange, signOut as serverSignOut, uploadPDF, listUserPDFs, downloadPDF, isServerConfigured } from '../services/api';

interface AppState {
  // ─── Settings ─────────────────────────────────────
  settings: AppSettings | null;
  isSettingsOpen: boolean;
  loadSettings: () => Promise<void>;
  saveSettings: (s: AppSettings) => Promise<void>;
  openSettings: () => void;
  closeSettings: () => void;
  switchProvider: (providerId: string) => Promise<void>;

  // ─── Auth ──────────────────────────────────────────
  serverUser: { id: string; email: string } | null;
  isAuthOpen: boolean;
  authBusy: boolean;
  authMsg: string;
  initServer: () => Promise<void>;
  openAuth: () => void;
  closeAuth: () => void;
  signOut: () => Promise<void>;
  syncToServer: () => Promise<{ uploaded: number; failed: number }>;
  restoreFromServer: () => Promise<number>;

  // ─── Folders ──────────────────────────────────────
  folders: PDFFolder[];
  loadFolders: () => Promise<void>;
  addFolder: (name: string) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;

  // ─── Files ────────────────────────────────────────
  files: PDFFile[];
  currentFileId: string | null;
  currentFile: PDFFile | null;
  pdfText: string;
  loadFiles: () => Promise<void>;
  addFile: (f: PDFFile) => Promise<void>;
  deleteFile: (id: string) => Promise<void>;
  selectFile: (id: string) => void;
  renameFile: (id: string, newName: string) => Promise<void>;
  moveFile: (id: string, folderId: string | undefined) => Promise<void>;

  // ─── PDF View ─────────────────────────────────────
  viewMode: ViewMode;
  currentPage: number;
  totalPages: number;
  scale: number;
  setViewMode: (m: ViewMode) => void;
  setCurrentPage: (p: number) => void;
  setTotalPages: (p: number) => void;
  setScale: (s: number) => void;
  continuousPage: boolean;
  setContinuousPage: (v: boolean) => void;

  // ─── Selection ────────────────────────────────────
  selectedText: string;
  selectionPosition: { x: number; y: number } | null;
  setSelectedText: (t: string, pos?: { x: number; y: number }) => void;
  clearSelection: () => void;

  // ─── Notes ────────────────────────────────────────
  notes: Note[];
  loadNotes: () => Promise<void>;
  addNote: (n: Note) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;

  // ─── Chat ─────────────────────────────────────────
  messages: ChatMessage[];
  isLoading: boolean;
  loadMessages: () => Promise<void>;
  sendMessage: (content: string) => Promise<void>;
  clearMessages: () => Promise<void>;

  // ─── Flashcards ───────────────────────────────────
  flashcards: Flashcard[];
  fcLoading: boolean;
  generateFlashcards: () => Promise<void>;

  // ─── Quiz ─────────────────────────────────────────
  quizQuestions: QuizQuestion[];
  quizAnswers: Record<string, number>;
  quizLoading: boolean;
  generateQuiz: () => Promise<void>;
  setQuizAnswer: (id: string, answer: number) => void;
  resetQuiz: () => void;

  // ─── Knowledge Graph ──────────────────────────────
  knowledgeGraph: string;
  kgLoading: boolean;
  generateKnowledgeGraph: () => Promise<void>;

  // ─── Quick Actions ────────────────────────────────
  fileToInfograph: () => Promise<void>;
  fileToGame: () => Promise<void>;

  // ─── Tabs ─────────────────────────────────────────
  activeTab: TabType;
  setActiveTab: (t: TabType) => void;
}

function getSettingsOrThrow(s: AppSettings | null): AppSettings {
  if (!s || !s.activeProvider || !s.providers?.[s.activeProvider]?.apiKey) {
    throw new Error('请先在设置中配置 API Key');
  }
  return s;
}

export const useStore = create<AppState>((set, get) => ({
  // ═══════════════════════════════════════════════════
  // Settings
  // ═══════════════════════════════════════════════════
  settings: null,
  isSettingsOpen: false,

  loadSettings: async () => {
    const s = await StorageService.getSettings();
    // If no activeProvider or providers, show settings
    if (!s?.activeProvider || !s?.providers) set({ isSettingsOpen: true });
    else set({ settings: s });
  },

  saveSettings: async (s: AppSettings) => {
    await StorageService.saveSettings(s);
    set({ settings: s, isSettingsOpen: false });
  },

  openSettings: () => set({ isSettingsOpen: true }),
  closeSettings: () => set({ isSettingsOpen: false }),

  switchProvider: async (providerId: string) => {
    const state = get();
    if (!state.settings) return;
    const newSettings: AppSettings = { ...state.settings, activeProvider: providerId };
    await StorageService.saveSettings(newSettings);
    set({ settings: newSettings });
  },

  // ═══════════════════════════════════════════════════
  // Auth
  // ═══════════════════════════════════════════════════
  serverUser: null,
  isAuthOpen: false,
  authBusy: false,
  authMsg: '',

  initServer: async () => {
    if (!isServerConfigured()) return;
    try {
      const user = await initServer();
      if (user) set({ serverUser: user });
      onAuthChange((user) => {
        set({ serverUser: user });
        if (user) set({ isAuthOpen: false, authMsg: '' });
      });
    } catch { /* server not reachable */ }
  },

  openAuth: () => set({ isAuthOpen: true, authMsg: '' }),
  closeAuth: () => set({ isAuthOpen: false, authMsg: '' }),

  signOut: async () => {
    await serverSignOut();
    set({ serverUser: null, authMsg: '已退出登录' });
  },

  syncToServer: async () => {
    const user = get().serverUser;
    if (!user) throw new Error('未登录');
    let uploaded = 0;
    let failed = 0;
    const files = await StorageService.getAllFiles();
    for (const f of files) {
      try {
        await uploadPDF(user.id, f.id, f.name, f.data.slice(0));
        uploaded++;
      } catch (e: any) {
        failed++;
        console.warn(`Upload failed for ${f.name}:`, e.message);
      }
    }
    return { uploaded, failed };
  },

  restoreFromServer: async () => {
    const user = get().serverUser;
    if (!user) throw new Error('未登录');
    let downloaded = 0;
    const localFiles = await StorageService.getAllFiles();
    const localIds = new Set(localFiles.map(f => f.id));
    try {
      const remoteItems = await listUserPDFs(user.id);
      for (const item of remoteItems) {
        if (!item.id) continue;
        if (localIds.has(item.id)) continue;
        try {
          const data = await downloadPDF(user.id, item.id!, item.name);
          await StorageService.saveFile({
            id: item.id,
            name: item.name,
            data,
            size: data.byteLength,
            pageCount: 0,
            addedAt: Date.now(),
          });
          downloaded++;
        } catch (e: any) {
          console.warn(`Download failed for ${item.name}:`, e.message);
        }
      }
    } catch (e: any) {
      console.warn('listUserPDFs failed:', e.message);
    }
    return downloaded;
  },

  // ═══════════════════════════════════════════════════
  // Folders
  // ═══════════════════════════════════════════════════
  folders: [],

  loadFolders: async () => {
    set({ folders: await StorageService.getAllFolders() });
  },

  addFolder: async (name: string) => {
    const folder: PDFFolder = {
      id: crypto.randomUUID(),
      name,
      parentId: null,
      createdAt: Date.now(),
    };
    await StorageService.saveFolder(folder);
    get().loadFolders();
  },

  deleteFolder: async (id: string) => {
    await StorageService.deleteFolder(id);
    get().loadFolders();
    get().loadFiles();
  },

  // ═══════════════════════════════════════════════════
  // Files
  // ═══════════════════════════════════════════════════
  files: [],
  currentFileId: null,
  currentFile: null,
  pdfText: '',

  loadFiles: async () => {
    const files = await StorageService.getAllFiles();
    set({ files });
    if (files.length > 0 && !get().currentFileId) {
      get().selectFile(files[0].id);
    }
  },

  addFile: async (f: PDFFile) => {
    await StorageService.saveFile(f);
    const files = await StorageService.getAllFiles();
    set({ files });
    get().selectFile(f.id);
  },

  deleteFile: async (id: string) => {
    await StorageService.deleteFile(id);
    const files = await StorageService.getAllFiles();
    if (get().currentFileId === id) {
      set({ currentFileId: null, currentFile: null, pdfText: '', files, messages: [], notes: [], flashcards: [] });
    } else {
      set({ files });
    }
  },

  renameFile: async (id: string, newName: string) => {
    await StorageService.renameFile(id, newName);
    const files = await StorageService.getAllFiles();
    const currentFile = files.find(f => f.id === id) || get().currentFile;
    set({ files, currentFile });
  },

  moveFile: async (id: string, folderId: string | undefined) => {
    await StorageService.moveFile(id, folderId);
    set({ files: await StorageService.getAllFiles() });
  },

  selectFile: async (id: string) => {
    const file = get().files.find(f => f.id === id) || null;
    set({
      currentFileId: id,
      currentFile: file,
      currentPage: 1,
      selectedText: '', selectionPosition: null,
      messages: [], notes: [], flashcards: [],
      quizQuestions: [], quizAnswers: {},
      knowledgeGraph: '', pdfText: '', activeTab: 'chat',
    });
    if (file) {
      get().loadMessages();
      get().loadNotes();
      try {
        const text = await extractText(file.data.slice(0));
        set({ pdfText: text });
      } catch (e) {
        console.error('Extract text error:', e);
      }
    }
  },

  // ═══════════════════════════════════════════════════
  // PDF View
  // ═══════════════════════════════════════════════════
  viewMode: 'original',
  currentPage: 1,
  totalPages: 0,
  scale: 1.0,
  continuousPage: false,
  setViewMode: (m) => set({ viewMode: m }),
  setCurrentPage: (p) => set({ currentPage: p }),
  setTotalPages: (p) => set({ totalPages: p }),
  setScale: (s) => set({ scale: s }),
  setContinuousPage: (v) => set({ continuousPage: v }),

  // ═══════════════════════════════════════════════════
  // Selection
  // ═══════════════════════════════════════════════════
  selectedText: '',
  selectionPosition: null,
  setSelectedText: (text, pos) => set({ selectedText: text, selectionPosition: pos || null }),
  clearSelection: () => set({ selectedText: '', selectionPosition: null }),

  // ═══════════════════════════════════════════════════
  // Notes
  // ═══════════════════════════════════════════════════
  notes: [],
  loadNotes: async () => {
    const fid = get().currentFileId;
    if (!fid) return;
    set({ notes: await StorageService.getNotes(fid) });
  },
  addNote: async (n) => { await StorageService.saveNote(n); get().loadNotes(); },
  deleteNote: async (id) => { await StorageService.deleteNote(id); get().loadNotes(); },

  // ═══════════════════════════════════════════════════
  // Chat
  // ═══════════════════════════════════════════════════
  messages: [],
  isLoading: false,

  loadMessages: async () => {
    const fid = get().currentFileId;
    if (!fid) return;
    set({ messages: await StorageService.getMessages(fid) });
  },

  sendMessage: async (content: string) => {
    const state = get();
    if (!state.currentFileId || !state.settings?.providers?.[state.settings.activeProvider]?.apiKey) return;

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      fileId: state.currentFileId,
      role: 'user', content, timestamp: Date.now(),
    };
    await StorageService.saveMessage(userMsg);
    set(s => ({ messages: [...s.messages, userMsg], isLoading: true }));

    try {
      const settings = getSettingsOrThrow(state.settings);
      const context = state.selectedText || state.pdfText;
      const assistantId = crypto.randomUUID();
      let fullResp = '';

      await ai.chat(settings, content, context, (chunk) => {
        fullResp += chunk;
        set(s => ({
          messages: s.messages.map(m => m.id === assistantId ? { ...m, content: fullResp } : m),
        }));
      });

      const assistantMsg: ChatMessage = {
        id: assistantId,
        fileId: state.currentFileId,
        role: 'assistant',
        content: fullResp,
        timestamp: Date.now(),
      };
      await StorageService.saveMessage(assistantMsg);
      set(s => ({
        messages: s.messages.some(m => m.id === assistantId)
          ? s.messages.map(m => m.id === assistantId ? { ...m, content: fullResp } : m)
          : [...s.messages, assistantMsg],
      }));
    } catch (err: any) {
      const errMsg: ChatMessage = {
        id: crypto.randomUUID(),
        fileId: state.currentFileId,
        role: 'assistant',
        content: `❌ ${err.message}`,
        timestamp: Date.now(),
      };
      await StorageService.saveMessage(errMsg);
      set(s => ({ messages: [...s.messages, errMsg] }));
    } finally {
      set({ isLoading: false });
    }
  },

  clearMessages: async () => {
    const fid = get().currentFileId;
    if (!fid) return;
    await StorageService.clearMessages(fid);
    set({ messages: [] });
  },

  // ═══════════════════════════════════════════════════
  // Flashcards
  // ═══════════════════════════════════════════════════
  flashcards: [],
  fcLoading: false,

  generateFlashcards: async () => {
    const state = get();
    if (!state.currentFileId || !state.pdfText) return;
    set({ fcLoading: true });
    try {
      const settings = getSettingsOrThrow(state.settings);
      const cards = await ai.generateFlashcards(settings, state.pdfText);
      set({
        flashcards: cards.map((c, i) => ({
          id: `fc-${Date.now()}-${i}`,
          fileId: state.currentFileId!,
          question: c.question,
          answer: c.answer,
          createdAt: Date.now(),
        })),
      });
    } catch (err: any) { console.error(err); }
    finally { set({ fcLoading: false }); }
  },

  // ═══════════════════════════════════════════════════
  // Quiz
  // ═══════════════════════════════════════════════════
  quizQuestions: [],
  quizAnswers: {},
  quizLoading: false,

  generateQuiz: async () => {
    const state = get();
    if (!state.currentFileId || !state.pdfText) return;
    set({ quizLoading: true, quizQuestions: [], quizAnswers: {} });
    try {
      const settings = getSettingsOrThrow(state.settings);
      const questions = await ai.generateQuiz(settings, state.pdfText);
      set({
        quizQuestions: questions.map((q, i) => ({
          id: `q-${Date.now()}-${i}`,
          fileId: state.currentFileId!,
          question: q.question,
          options: q.options,
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
        })),
      });
    } catch (err: any) { console.error(err); }
    finally { set({ quizLoading: false }); }
  },

  setQuizAnswer: (id, answer) => set(s => ({ quizAnswers: { ...s.quizAnswers, [id]: answer } })),
  resetQuiz: () => set({ quizQuestions: [], quizAnswers: {} }),

  // ═══════════════════════════════════════════════════
  // Knowledge Graph
  // ═══════════════════════════════════════════════════
  knowledgeGraph: '',
  kgLoading: false,

  generateKnowledgeGraph: async () => {
    const state = get();
    if (!state.currentFileId || !state.pdfText) return;
    set({ kgLoading: true });
    try {
      const settings = getSettingsOrThrow(state.settings);
      const result = await ai.generateInfograph(settings, state.pdfText);
      set({ knowledgeGraph: result });
    } catch (err: any) { set({ knowledgeGraph: `❌ ${err.message}` }); }
    finally { set({ kgLoading: false }); }
  },

  // ═══════════════════════════════════════════════════
  // Quick actions
  // ═══════════════════════════════════════════════════
  fileToInfograph: async () => { set({ activeTab: 'knowledge' }); get().generateKnowledgeGraph(); },
  fileToGame: async () => { set({ activeTab: 'flashcards' }); get().generateFlashcards(); },

  // ═══════════════════════════════════════════════════
  // Tabs
  // ═══════════════════════════════════════════════════
  activeTab: 'chat',
  setActiveTab: (t) => set({ activeTab: t }),
}));
