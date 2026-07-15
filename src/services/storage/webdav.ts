/**
 * WebDAV storage provider implementation.
 * Uses standard WebDAV methods: PROPFIND, MKCOL, PUT, GET, MOVE, DELETE.
 * Compatible with Nextcloud, ownCloud, 坚果云, and other standard WebDAV servers.
 */

import { IStorageProvider, StorageFileInfo, WebDAVConfig, StorageProviderConfig } from './types';

export class WebDAVProvider implements IStorageProvider {
  readonly type = 'webdav';
  config: WebDAVConfig;

  private get authHeader(): string {
    return 'Basic ' + btoa(`${this.config.username}:${this.config.password}`);
  }

  private get baseUrl(): string {
    let url = this.config.serverUrl.replace(/\/+$/, '');
    let root = this.config.rootDir.replace(/^\/+/, '').replace(/\/+$/, '');
    if (root) url += '/' + encodeURI(root);
    return url;
  }

  constructor(config: WebDAVConfig) {
    this.config = config;
  }

  /** Full URL for a path relative to the root */
  private url(path: string): string {
    // Remove leading slash, encode properly
    const clean = path.replace(/^\/+/, '');
    return this.baseUrl + (clean ? '/' + clean.split('/').map(encodeURIComponent).join('/') : '');
  }

  private async req(method: string, path: string, body?: BodyInit, headers?: Record<string, string>): Promise<Response> {
    const h: Record<string, string> = {
      'Authorization': this.authHeader,
      ...(headers || {}),
    };
    const res = await fetch(this.url(path), { method, headers: h, body });
    return res;
  }

  async testConnection(): Promise<{ ok: boolean; message: string }> {
    try {
      // OPTIONS to check server capabilities
      const res = await fetch(this.config.serverUrl.replace(/\/+$/, ''), {
        method: 'OPTIONS',
        headers: { 'Authorization': this.authHeader },
      });
      if (res.status === 401) return { ok: false, message: '认证失败：用户名或密码错误' };
      if (res.status === 403) return { ok: false, message: '权限不足' };
      if (res.status === 404) return { ok: false, message: '服务器地址不存在，请检查 URL' };
      if (!res.ok) return { ok: false, message: `连接失败 (HTTP ${res.status})` };

      // Check DAV support
      const dav = res.headers.get('DAV');
      if (!dav) return { ok: false, message: '服务器未返回 WebDAV 支持标记，可能不是 WebDAV 服务' };

      // Try PROPFIND on root
      const prop = await this.req('PROPFIND', '/', undefined, {
        'Depth': '0',
        'Content-Type': 'application/xml',
      });
      if (prop.status === 404) {
        // Root doesn't exist, try creating it
        await this.createDirectory('/');
        return { ok: true, message: '连接成功，根目录已创建' };
      }
      if (!prop.ok) return { ok: false, message: `根目录访问失败 (HTTP ${prop.status})` };

      return { ok: true, message: '连接成功' };
    } catch (err: any) {
      if (err.message?.includes('Failed to fetch')) {
        return { ok: false, message: '无法连接到服务器：请检查地址和网络，或确认 HTTPS 证书是否有效' };
      }
      return { ok: false, message: `连接失败: ${err.message}` };
    }
  }

  async listFiles(path: string): Promise<StorageFileInfo[]> {
    const res = await this.req('PROPFIND', path, undefined, {
      'Depth': '1',
      'Content-Type': 'application/xml',
    });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`PROPFIND failed: ${res.status}`);

    const xml = await res.text();
    return this.parsePropfind(xml, path);
  }

  private parsePropfind(xml: string, basePath: string): StorageFileInfo[] {
    const results: StorageFileInfo[] = [];
    const regex = /<D:response>([\s\S]*?)<\/D:response>/g;
    let match;
    while ((match = regex.exec(xml)) !== null) {
      const block = match[1];
      const href = this.extractXml(block, 'D:href');
      if (!href) continue;

      const isDir = block.includes('<D:collection/>') || block.includes('<lp1:collection/>');
      const sizeStr = this.extractXml(block, 'D:getcontentlength') || this.extractXml(block, 'lp1:getcontentlength') || '0';
      const mime = this.extractXml(block, 'D:getcontenttype') || (isDir ? 'httpd/unix-directory' : 'application/octet-stream');
      const mod = this.extractXml(block, 'D:getlastmodified') || this.extractXml(block, 'lp1:getlastmodified') || '';
      const etag = this.extractXml(block, 'D:getetag') || '';

      // Decode href and make relative
      let relPath = decodeURIComponent(href.replace(/^.*\/remote\.php\/dav\/files\/[^/]+\//, '/'));
      if (!relPath.startsWith('/')) relPath = '/' + relPath;

      // Skip the base path itself
      if (relPath === (basePath.startsWith('/') ? basePath : '/' + basePath).replace(/\/$/, '')) continue;

      results.push({
        path: relPath,
        name: relPath.split('/').filter(Boolean).pop() || '',
        size: parseInt(sizeStr) || 0,
        mimeType: mime,
        modifiedAt: mod,
        isDirectory: isDir,
        etag,
      });
    }
    return results;
  }

  private extractXml(xml: string, tag: string): string | null {
    // Try both namespace variants
    const regex1 = new RegExp(`<${tag}[^>]*>([^<]*)<\\/${tag}>`);
    const m1 = regex1.exec(xml);
    if (m1) return m1[1].trim();

    const shortTag = tag.replace(/^[^:]+:/, '');
    if (shortTag !== tag) {
      const regex2 = new RegExp(`<${shortTag}[^>]*>([^<]*)<\\/${shortTag}>`);
      const m2 = regex2.exec(xml);
      if (m2) return m2[1].trim();
    }
    return null;
  }

  async createDirectory(path: string): Promise<void> {
    const res = await this.req('MKCOL', path);
    if (res.status === 405) return; // already exists
    if (!res.ok && res.status !== 201) throw new Error(`MKCOL failed: ${res.status}`);
  }

  async uploadFile(path: string, data: ArrayBuffer | Blob): Promise<void> {
    // Upload to temp name first, then rename (atomic upload)
    const tempPath = path + '.uploading';
    const putRes = await this.req('PUT', tempPath, data, {
      'Content-Type': 'application/octet-stream',
    });
    if (!putRes.ok) {
      const body = await putRes.text().catch(() => '');
      throw new Error(`PUT failed (${putRes.status}): ${body.slice(0, 200)}`);
    }
    // Rename temp → final
    try {
      await this.moveFile(tempPath, path);
    } catch {
      // If MOVE fails, try deleting and uploading directly
      await this.deleteFile(path);
      const retry = await this.req('PUT', path, data, {
        'Content-Type': 'application/octet-stream',
      });
      if (!retry.ok) throw new Error(`PUT retry failed: ${retry.status}`);
      // Clean up temp
      try { await this.deleteFile(tempPath); } catch { /* ignore */ }
    }
  }

  async downloadFile(path: string): Promise<ArrayBuffer> {
    const res = await this.req('GET', path);
    if (!res.ok) throw new Error(`GET failed: ${res.status}`);
    return res.arrayBuffer();
  }

  async moveFile(fromPath: string, toPath: string): Promise<void> {
    const destUrl = this.url(toPath);
    const res = await this.req('MOVE', fromPath, undefined, {
      'Destination': destUrl,
      'Overwrite': 'T',
    });
    if (!res.ok && res.status !== 201 && res.status !== 204) {
      throw new Error(`MOVE failed: ${res.status}`);
    }
  }

  async deleteFile(path: string): Promise<void> {
    // Try moving to backup first
    const backupPath = '/.backups/deleted/' + path.replace(/^\//, '');
    try {
      await this.createDirectory('/.backups/deleted');
      await this.moveFile(path, backupPath);
      return;
    } catch { /* fall through to direct delete */ }

    const res = await this.req('DELETE', path);
    if (!res.ok && res.status !== 204 && res.status !== 404) {
      throw new Error(`DELETE failed: ${res.status}`);
    }
  }

  async getFileInfo(path: string): Promise<StorageFileInfo | null> {
    try {
      const res = await this.req('PROPFIND', path, undefined, {
        'Depth': '0',
        'Content-Type': 'application/xml',
      });
      if (!res.ok) return null;
      const xml = await res.text();
      const items = this.parsePropfind(xml, path);
      return items[0] || null;
    } catch {
      return null;
    }
  }

  // Re-create with updated config
  withConfig(config: Partial<WebDAVConfig>): WebDAVProvider {
    return new WebDAVProvider({ ...this.config, ...config });
  }
}
