/**
 * Sync engine — manages the synchronization between local IndexedDB and remote WebDAV.
 */

import { WebDAVProvider } from './webdav';
import { StorageFileInfo, SyncEntry, SyncStatus } from './types';
import { StorageService } from '../storage';

const SYNC_PREFIX = 'pdf-ai-reader/';
const SYNC_MANIFEST = 'manifest.json';

export interface SyncManifest {
  version: number;
  deviceId: string;
  lastSyncAt: string;
  files: Record<string, {
    localPath: string;
    remotePath: string;
    localModifiedAt: string;
    remoteModifiedAt: string;
    size: number;
    hash: string;
  }>;
}

class SyncEngine {
  private provider: WebDAVProvider | null = null;
  private _stats = { uploaded: 0, downloaded: 0, failed: 0 };

  private _status: SyncStatus = {
    syncing: false,
    lastSyncAt: null,
    error: null,
    pendingUpload: 0,
    pendingDownload: 0,
    uploaded: 0,
    downloaded: 0,
    failed: 0,
  };
  private deviceId = '';

  get status(): SyncStatus { return { ...this._status }; }

  init(provider: WebDAVProvider, deviceId: string) {
    this.provider = provider;
    this.deviceId = deviceId;
  }

  isConnected(): boolean {
    return this.provider !== null;
  }

  async testConnection(): Promise<string> {
    if (!this.provider) return '未配置 WebDAV';
    const result = await this.provider.testConnection();
    return result.ok ? `连接成功: ${result.message}` : `连接失败: ${result.message}`;
  }

  /** Full sync: upload local changes, download remote changes */
  async sync(): Promise<SyncStatus> {
    if (!this.provider) throw new Error('WebDAV 未配置');
    this._stats = { uploaded: 0, downloaded: 0, failed: 0 };
    this._status = { ...this._status, syncing: true, error: null };
    try {
      const startDir = SYNC_PREFIX;

      // Step 1: Ensure directories exist
      await this.provider.createDirectory(startDir);
      await this.provider.createDirectory(startDir + 'documents');
      await this.provider.createDirectory(startDir + 'settings');

      // Step 2: Upload local files
      const allFiles = await StorageService.getAllFiles();
      this._status.pendingUpload = allFiles.length;
      this._stats.uploaded = 0;
      this._stats.failed = 0;
      for (const file of allFiles) {
        const docDir = `${startDir}documents/${file.id}`;
        // Filename is encoded by webdav.ts url() — don't double-encode here
        const remotePath = `${docDir}/${file.name}`;
        try {
          // Ensure the document subdirectory exists
          await this.provider.createDirectory(docDir);
          // Check if remote exists and is newer
          const remoteInfo = await this.provider.getFileInfo(remotePath);
          if (remoteInfo && new Date(remoteInfo.modifiedAt) > new Date(file.addedAt)) {
            // Remote is newer, skip upload (may download later)
            continue;
          }
          await this.provider.uploadFile(remotePath, file.data.slice(0));
          // Upload metadata
          const meta = JSON.stringify({
            documentId: file.id,
            originalFileName: file.name,
            fileSize: file.size,
            pageCount: file.pageCount,
            addedAt: file.addedAt,
            folderId: file.folderId || null,
          });
          await this.provider.uploadFile(`${docDir}/metadata.json`, new TextEncoder().encode(meta).buffer);
          this._stats.uploaded++;
        } catch (e: any) {
          this._stats.failed++;
          console.warn(`Sync upload failed for ${file.name}:`, e.message);
        }
      }

      // Step 3: Download remote files not in local
      const docDirs = await this.provider.listFiles(startDir + 'documents');
      const localIds = new Set(allFiles.map(f => f.id));
      this._stats.downloaded = 0;
      for (const dir of docDirs) {
        if (!dir.isDirectory) continue;
        // Extract UUID from path like "pdf-ai-reader/documents/550e8400-..."
        const docId = dir.path.split('/').filter(Boolean).pop() || '';
        if (!docId || docId === 'documents') continue;
        if (localIds.has(docId)) continue;

        try {
          // List files inside this document directory to find the PDF
          const innerFiles = await this.provider.listFiles(dir.path);
          let pdfPath = '';
          let pdfModified = '';
          let pdfName = '';
          for (const f of innerFiles) {
            if (f.isDirectory) continue;
            const name = f.name.toLowerCase();
            if (name.endsWith('.pdf')) {
              pdfPath = f.path;
              pdfModified = f.modifiedAt;
              pdfName = f.name; // original name from server (already decoded)
              break;
            }
          }
          if (!pdfPath) continue; // no PDF found in this directory

          const data = await this.provider.downloadFile(pdfPath);
          // Try to read metadata
          let meta: any = {};
          try {
            const metaBuf = await this.provider.downloadFile(`${startDir}documents/${docId}/metadata.json`);
            meta = JSON.parse(new TextDecoder().decode(metaBuf));
          } catch { /* no metadata */ }
          const fileObj = {
            id: docId,
            name: meta.originalFileName || pdfName,
            data: data,
            size: data.byteLength,
            pageCount: meta.pageCount || 0,
            addedAt: pdfModified ? new Date(pdfModified).getTime() : Date.now(),
            folderId: meta.folderId || undefined,
          };
          await StorageService.saveFile(fileObj);
          this._stats.downloaded++;
        } catch (e: any) {
          this._stats.failed++;
          console.warn(`Sync download failed for ${docId}:`, e.message);
        }
      }

      // Step 4: Upload settings
      try {
        const settings = await StorageService.getSettings();
        if (settings) {
          await this.provider.uploadFile(
            `${startDir}settings/plugin-settings.json`,
            new TextEncoder().encode(JSON.stringify(settings)).buffer,
          );
        }
      } catch { /* settings sync is best-effort */ }

      // Save manifest
      const manifest: SyncManifest = {
        version: 1,
        deviceId: this.deviceId,
        lastSyncAt: new Date().toISOString(),
        files: {},
      };
      for (const f of allFiles) {
        manifest.files[f.id] = {
          localPath: f.id,
          remotePath: `${startDir}documents/${f.id}/${f.name}`,
          localModifiedAt: new Date(f.addedAt).toISOString(),
          remoteModifiedAt: new Date().toISOString(),
          size: f.size,
          hash: '',
        };
      }
      await this.provider.uploadFile(
        startDir + SYNC_MANIFEST,
        new TextEncoder().encode(JSON.stringify(manifest, null, 2)).buffer,
      );

      this._status = {
        syncing: false,
        lastSyncAt: manifest.lastSyncAt,
        error: null,
        pendingUpload: 0,
        pendingDownload: 0,
        uploaded: this._stats.uploaded,
        downloaded: this._stats.downloaded,
        failed: this._stats.failed,
      };
    } catch (err: any) {
      this._status = { ...this._status, syncing: false, error: err.message, uploaded: this._stats.uploaded, downloaded: this._stats.downloaded, failed: this._stats.failed };
    }
    return this._status;
  }

  /** Restore files from WebDAV */
  async restore(): Promise<number> {
    if (!this.provider) throw new Error('WebDAV 未配置');
    const startDir = SYNC_PREFIX;

    const docDirs = await this.provider.listFiles(startDir + 'documents');
    let restored = 0;
    for (const dir of docDirs) {
      if (!dir.isDirectory) continue;
      const docId = dir.path.split('/').filter(Boolean).pop() || '';
      if (!docId || docId === 'documents') continue;

      try {
        // List files inside this document directory to find the PDF
        const innerFiles = await this.provider.listFiles(dir.path);
        let pdfPath = '';
        let pdfModified = '';
        let pdfName = '';
        for (const f of innerFiles) {
          if (f.isDirectory) continue;
          const name = f.name.toLowerCase();
          if (name.endsWith('.pdf')) {
            pdfPath = f.path;
            pdfModified = f.modifiedAt;
            pdfName = f.name;
            break;
          }
        }
        if (!pdfPath) continue;

        const data = await this.provider.downloadFile(pdfPath);
        let meta: any = {};
        try {
          const metaBuf = await this.provider.downloadFile(`${startDir}documents/${docId}/metadata.json`);
          meta = JSON.parse(new TextDecoder().decode(metaBuf));
        } catch { /* no metadata */ }
        await StorageService.saveFile({
          id: docId,
          name: meta.originalFileName || pdfName,
          data,
          size: data.byteLength,
          pageCount: meta.pageCount || 0,
          addedAt: pdfModified ? new Date(pdfModified).getTime() : Date.now(),
          folderId: meta.folderId || undefined,
        });
        restored++;
      } catch (e: any) {
        console.warn(`Restore failed for ${docId}:`, e.message);
      }
    }
    return restored;
  }
}

export const syncEngine = new SyncEngine();
