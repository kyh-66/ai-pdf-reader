/**
 * API client for the custom PDF server.
 * Replaces the old supabase.ts module.
 */

// ─── Config ─────────────────────────────────────────────────

const CONFIG_KEY = 'serverConfig';
const TOKEN_KEY = 'serverToken';
const USER_KEY = 'serverUser';

interface ServerConfig {
  url: string;
}

interface StoredUser {
  id: string;
  email: string;
}

export function getServerUrl(): string {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) return JSON.parse(raw).url || '';
  } catch { /* ignore */ }
  return '';
}

export function saveServerConfig(c: ServerConfig) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
}

export function isServerConfigured(): boolean {
  return !!getServerUrl();
}

// ─── Token management ──────────────────────────────────────

function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || '';
}

function saveToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

function getStoredUser(): StoredUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function saveUser(user: StoredUser) {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

// ─── HTTP helpers ──────────────────────────────────────────

async function apiPost(path: string, body?: any): Promise<any> {
  const base = getServerUrl().replace(/\/+$/, '');
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function apiGet(path: string): Promise<any> {
  const base = getServerUrl().replace(/\/+$/, '');
  const res = await fetch(`${base}${path}`, {
    headers: { ...authHeader() },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function apiUpload(path: string, formData: FormData): Promise<any> {
  const base = getServerUrl().replace(/\/+$/, '');
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: authHeader(),
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function authHeader(): Record<string, string> {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ─── Auth callbacks ────────────────────────────────────────

type AuthCallback = (user: StoredUser | null) => void;
let _onAuthChange: AuthCallback | null = null;

export function onAuthChange(cb: AuthCallback) {
  _onAuthChange = cb;
}

function notifyAuth(user: StoredUser | null) {
  _onAuthChange?.(user);
}

// ─── Auth API ──────────────────────────────────────────────

export async function signUp(email: string, password: string) {
  const data = await apiPost('/api/auth/register', { email, password });
  saveToken(data.token);
  saveUser(data.user);
  notifyAuth(data.user);
  return data;
}

export async function signIn(email: string, password: string) {
  const data = await apiPost('/api/auth/login', { email, password });
  saveToken(data.token);
  saveUser(data.user);
  notifyAuth(data.user);
  return data;
}

export async function signOut() {
  clearToken();
  notifyAuth(null);
}

export async function getSession(): Promise<StoredUser | null> {
  const token = getToken();
  if (!token) return null;
  try {
    const data = await apiGet('/api/auth/me');
    if (data.user) {
      saveUser(data.user);
      return data.user;
    }
  } catch {
    clearToken();
  }
  return null;
}

// ─── File API ──────────────────────────────────────────────

export async function uploadPDF(
  userId: string,
  fileId: string,
  fileName: string,
  data: ArrayBuffer,
): Promise<string> {
  const form = new FormData();
  form.append('file', new Blob([data], { type: 'application/pdf' }), fileName);
  form.append('fileId', fileId);
  form.append('fileName', fileName);
  const result = await apiUpload('/api/files/upload', form);
  return result.path;
}

export async function downloadPDF(_userId: string, fileId: string, fileName: string): Promise<ArrayBuffer> {
  const base = getServerUrl().replace(/\/+$/, '');
  const res = await fetch(`${base}/api/files/${encodeURIComponent(fileId)}/${encodeURIComponent(fileName)}`, {
    headers: authHeader(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.arrayBuffer();
}

export async function listUserPDFs(_userId: string): Promise<{ name: string; id: string | null; path: string }[]> {
  const data = await apiGet('/api/files');
  return (data.files || []).map((f: any) => ({
    name: f.file_name,
    id: f.file_id,
    path: `${f.user_id}/${f.file_id}/${f.file_name}`,
  }));
}

export async function deletePDF(_userId: string, fileId: string, fileName: string): Promise<void> {
  const base = getServerUrl().replace(/\/+$/, '');
  const res = await fetch(`${base}/api/files/${encodeURIComponent(fileId)}/${encodeURIComponent(fileName)}`, {
    method: 'DELETE',
    headers: authHeader(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
}

// ─── Init ──────────────────────────────────────────────────

export async function initServer(): Promise<StoredUser | null> {
  if (!isServerConfigured()) return null;
  const user = await getSession();
  if (user) notifyAuth(user);
  return user;
}
