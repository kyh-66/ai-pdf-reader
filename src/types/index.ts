export interface PDFFile {
  id: string;
  name: string;
  data: ArrayBuffer;
  size: number;
  pageCount: number;
  addedAt: number;
  folderId?: string;
}

export interface PDFFolder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
}

export interface Note {
  id: string;
  fileId: string;
  text: string;
  pageNumber?: number;
  selectedText?: string;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  fileId: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

export interface Flashcard {
  id: string;
  fileId: string;
  question: string;
  answer: string;
  createdAt: number;
}

export interface QuizQuestion {
  id: string;
  fileId: string;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
}

// ─── Per-provider config ─────────────────────────────
export interface ProviderConfig {
  apiKey: string;
  apiEndpoint: string;
  model: string;
}

// ─── AppSettings with per-provider keys ──────────────
export interface AppSettings {
  activeProvider: string;
  providers: Record<string, ProviderConfig>;
  maxTokens: number;
  temperature: number;
  systemPrompt: string;
  deviceId?: string;
}

export interface WebDAVSettings {
  serverUrl: string;
  username: string;
  password: string;
  rootDir: string;
  autoSync: boolean;
  syncIntervalMinutes: number;
}

export const PROVIDER_DEFAULTS: Record<string, { name: string; endpoint: string; model: string }> = {
  openai:   { name: 'OpenAI',       endpoint: 'https://api.openai.com/v1',              model: 'gpt-4o-mini' },
  deepseek: { name: 'DeepSeek',     endpoint: 'https://api.deepseek.com',               model: 'deepseek-chat' },
  moonshot: { name: 'Moonshot',     endpoint: 'https://api.moonshot.cn/v1',             model: 'moonshot-v1-8k' },
  tongyi:   { name: '通义千问',     endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-turbo' },
  gemini:   { name: 'Gemini',       endpoint: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.0-flash' },
  ollama:   { name: '本地 Ollama',  endpoint: 'http://localhost:11434/v1',              model: 'llama3' },
};

export const PROVIDER_LIST = ['openai', 'deepseek', 'moonshot', 'tongyi', 'gemini', 'ollama'] as const;
export type ProviderId = (typeof PROVIDER_LIST)[number];

export type ViewMode = 'original' | 'translated';
export type TabType = 'chat' | 'notes' | 'flashcards' | 'quiz' | 'knowledge';
