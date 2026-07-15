/**
 * Abstract storage provider interface for cloud sync.
 * Implementations: WebDAV, (future) OneDrive, Google Drive, S3, etc.
 */

export interface StorageFileInfo {
  path: string;
  name: string;
  size: number;
  mimeType: string;
  modifiedAt: string; // ISO-8601
  isDirectory: boolean;
  etag?: string;
}

export interface StorageProviderConfig {
  type: 'webdav' | 'onedrive' | 'googledrive' | 's3';
  enabled: boolean;
  autoSync: boolean;
  syncIntervalMinutes: number;
}

export interface WebDAVConfig extends StorageProviderConfig {
  type: 'webdav';
  serverUrl: string;
  username: string;
  password: string; // stored in chrome.storage.sync (background only)
  rootDir: string;  // e.g. /PDF-Assistant/
}

export interface SyncStatus {
  syncing: boolean;
  lastSyncAt: string | null;
  error: string | null;
  pendingUpload: number;
  pendingDownload: number;
  uploaded: number;
  downloaded: number;
  failed: number;
}

export interface SyncEntry {
  localPath: string;
  remotePath: string;
  status: 'pending_upload' | 'pending_download' | 'synced' | 'conflict' | 'error';
  localModifiedAt: string;
  remoteModifiedAt: string;
  localHash?: string;
  remoteHash?: string;
  size: number;
  lastError?: string;
}

export interface IStorageProvider {
  readonly type: string;
  readonly config: StorageProviderConfig;

  /** Test connectivity and permissions */
  testConnection(): Promise<{ ok: boolean; message: string }>;

  /** List files/dirs at path */
  listFiles(path: string): Promise<StorageFileInfo[]>;

  /** Create directory (MKCOL) */
  createDirectory(path: string): Promise<void>;

  /** Upload data to path (PUT) */
  uploadFile(path: string, data: ArrayBuffer | Blob): Promise<void>;

  /** Download file from path (GET) */
  downloadFile(path: string): Promise<ArrayBuffer>;

  /** Move/rename file (MOVE) */
  moveFile(fromPath: string, toPath: string): Promise<void>;

  /** Delete file (DELETE) */
  deleteFile(path: string): Promise<void>;

  /** Get file metadata */
  getFileInfo(path: string): Promise<StorageFileInfo | null>;
}
