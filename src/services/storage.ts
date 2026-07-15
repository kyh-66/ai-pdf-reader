import { PDFFile, Note, ChatMessage, AppSettings, PDFFolder } from '../types';

const DB_NAME = 'pdf-ai-reader';
const DB_VERSION = 3;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('files')) {
        const fs = db.createObjectStore('files', { keyPath: 'id' });
        fs.createIndex('folderId', 'folderId', { unique: false });
      }
      if (!db.objectStoreNames.contains('folders')) {
        db.createObjectStore('folders', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('notes')) {
        const ns = db.createObjectStore('notes', { keyPath: 'id' });
        ns.createIndex('fileId', 'fileId', { unique: false });
      }
      if (!db.objectStoreNames.contains('messages')) {
        const ms = db.createObjectStore('messages', { keyPath: 'id' });
        ms.createIndex('fileId', 'fileId', { unique: false });
        ms.createIndex('timestamp', 'timestamp', { unique: false });
      }
      if (!db.objectStoreNames.contains('flashcards')) {
        const fc = db.createObjectStore('flashcards', { keyPath: 'id' });
        fc.createIndex('fileId', 'fileId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const StorageService = {
  // ─── Folders ──────────────────────────────────────
  async getAllFolders(): Promise<PDFFolder[]> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('folders', 'readonly');
      const req = tx.objectStore('folders').getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },

  async saveFolder(folder: PDFFolder): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('folders', 'readwrite');
      tx.objectStore('folders').put(folder);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async deleteFolder(id: string): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['folders', 'files'], 'readwrite');
      tx.objectStore('folders').delete(id);
      // Move files in this folder back to root
      const index = tx.objectStore('files').index('folderId');
      index.openCursor(IDBKeyRange.only(id)).onsuccess = (e: any) => {
        const cursor = e.target.result;
        if (cursor) {
          const update = cursor.value;
          update.folderId = undefined;
          cursor.update(update);
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  // ─── Files ────────────────────────────────────────
  async getAllFiles(): Promise<PDFFile[]> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readonly');
      const req = tx.objectStore('files').getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },

  async saveFile(file: PDFFile): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite');
      tx.objectStore('files').put(file);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async renameFile(id: string, newName: string): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite');
      const req = tx.objectStore('files').get(id);
      req.onsuccess = () => {
        const file = req.result;
        if (file) {
          file.name = newName;
          tx.objectStore('files').put(file);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async moveFile(id: string, folderId: string | undefined): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite');
      const req = tx.objectStore('files').get(id);
      req.onsuccess = () => {
        const file = req.result;
        if (file) {
          file.folderId = folderId;
          tx.objectStore('files').put(file);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async deleteFile(id: string): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['files', 'notes', 'messages', 'flashcards'], 'readwrite');
      tx.objectStore('files').delete(id);

      const cleanStore = (storeName: string, indexName: string) => {
        const index = tx.objectStore(storeName).index(indexName);
        index.openCursor(IDBKeyRange.only(id)).onsuccess = (e: any) => {
          const cursor = e.target.result;
          if (cursor) { cursor.delete(); cursor.continue(); }
        };
      };
      cleanStore('notes', 'fileId');
      cleanStore('messages', 'fileId');
      cleanStore('flashcards', 'fileId');

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  // ─── Notes ────────────────────────────────────────
  async getNotes(fileId: string): Promise<Note[]> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('notes', 'readonly');
      const req = tx.objectStore('notes').index('fileId').getAll(fileId);
      req.onsuccess = () => {
        const r = req.result;
        r.sort((a, b) => a.createdAt - b.createdAt);
        resolve(r);
      };
      req.onerror = () => reject(req.error);
    });
  },

  async saveNote(note: Note): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('notes', 'readwrite');
      tx.objectStore('notes').put(note);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async deleteNote(id: string): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('notes', 'readwrite');
      tx.objectStore('notes').delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  // ─── Messages ─────────────────────────────────────
  async getMessages(fileId: string): Promise<ChatMessage[]> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('messages', 'readonly');
      const req = tx.objectStore('messages').index('fileId').getAll(fileId);
      req.onsuccess = () => {
        const r = req.result;
        r.sort((a, b) => a.timestamp - b.timestamp);
        resolve(r);
      };
      req.onerror = () => reject(req.error);
    });
  },

  async saveMessage(msg: ChatMessage): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('messages', 'readwrite');
      tx.objectStore('messages').put(msg);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async clearMessages(fileId: string): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('messages', 'readwrite');
      const index = tx.objectStore('messages').index('fileId');
      index.openCursor(IDBKeyRange.only(fileId)).onsuccess = (e: any) => {
        const cursor = e.target.result;
        if (cursor) { cursor.delete(); cursor.continue(); }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  // ─── Settings ─────────────────────────────────────
  async getSettings(): Promise<AppSettings | null> {
    return new Promise((resolve) => {
      chrome.storage.sync.get('appSettings', (result: Record<string, any>) => {
        if (result.appSettings) resolve(result.appSettings);
        else resolve(null);
      });
    });
  },

  async saveSettings(settings: AppSettings): Promise<void> {
    return new Promise((resolve) => {
      chrome.storage.sync.set({ appSettings: settings }, () => resolve());
    });
  },
};
