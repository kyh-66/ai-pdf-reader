import { useState, useEffect, useRef } from 'react';
import { useStore } from '../store/useStore';
import { Cloud, ChevronDown, ChevronUp, Eye, EyeOff, Zap, RefreshCw, Check } from 'lucide-react';

const WD_STORAGE_KEY = 'webdavConfig';

interface WDConfig {
  serverUrl: string;
  username: string;
  password: string;
  rootDir: string;
}

function loadConfig(): WDConfig {
  try {
    const raw = localStorage.getItem(WD_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return { serverUrl: '', username: '', password: '', rootDir: '/PDF-Assistant/' };
}

function saveConfig(c: WDConfig) {
  localStorage.setItem(WD_STORAGE_KEY, JSON.stringify(c));
}

export default function WebDavMenu() {
  const { loadFiles } = useStore();
  const [open, setOpen] = useState(false);
  const [cfg, setCfg] = useState<WDConfig>(loadConfig);
  const [showPw, setShowPw] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [connected, setConnected] = useState(false);
  const [result, setResult] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const update = (patch: Partial<WDConfig>) => {
    const next = { ...cfg, ...patch };
    setCfg(next);
    saveConfig(next);
    setResult('');
    setConnected(false);
  };

  const handleTest = async () => {
    if (!cfg.serverUrl.trim()) { setResult('请输入服务器地址'); return; }
    setTesting(true); setResult('');
    try {
      const { WebDAVProvider } = await import('../services/storage/webdav');
      const p = new WebDAVProvider({ type: 'webdav', enabled: true, autoSync: false, syncIntervalMinutes: 60, ...cfg });
      const r = await p.testConnection();
      setConnected(r.ok);
      setResult(r.ok ? '✅ ' + r.message : '❌ ' + r.message);
    } catch (err: any) { setResult('❌ ' + err.message); }
    setTesting(false);
  };

  const handleSync = async () => {
    if (!connected || !cfg.serverUrl.trim()) return;
    setSyncing(true); setResult('');
    try {
      const { WebDAVProvider } = await import('../services/storage/webdav');
      const { syncEngine } = await import('../services/storage/sync');
      const p = new WebDAVProvider({ type: 'webdav', enabled: true, autoSync: false, syncIntervalMinutes: 60, ...cfg });
      const deviceId = 'device-' + Date.now();
      syncEngine.init(p, deviceId);
      const status = await syncEngine.sync();
      if (status.error) { setResult('❌ ' + status.error); return; }
      const parts = ['✅ 同步完成'];
      if (status.uploaded > 0) parts.push(`上传 ${status.uploaded} 个`);
      if (status.downloaded > 0) parts.push(`下载 ${status.downloaded} 个`);
      if (status.failed > 0) parts.push(`失败 ${status.failed} 个`);
      if (status.uploaded === 0 && status.downloaded === 0 && !status.failed) parts.push('没有需要同步的文件');
      setResult(parts.join(' · '));
      await loadFiles();
    } catch (err: any) { setResult('❌ ' + err.message); }
    setSyncing(false);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 transition-colors ${
          connected ? 'text-emerald-400' : 'text-zinc-400'
        }`}
      >
        <Cloud size={14} />
        云端存储
        {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl shadow-black/50 py-3 px-3 z-50 w-[320px] animate-fade-in">
          <div className="space-y-2">
            <div>
              <label className="text-xs text-zinc-500 block mb-1">服务器地址</label>
              <input type="url" value={cfg.serverUrl} onChange={e => update({ serverUrl: e.target.value })}
                placeholder="https://dav.jianguoyun.com/dav/"
                className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500" />
            </div>
            <div className="flex gap-1.5">
              <div className="flex-1">
                <label className="text-xs text-zinc-500 block mb-1">用户名</label>
                <input type="text" value={cfg.username} onChange={e => update({ username: e.target.value })}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200" />
              </div>
              <div className="flex-1">
                <label className="text-xs text-zinc-500 block mb-1">密码</label>
                <div className="relative">
                  <input type={showPw ? 'text' : 'password'} value={cfg.password} onChange={e => update({ password: e.target.value })}
                    className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 pr-8" />
                  <button onClick={() => setShowPw(!showPw)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300">
                    {showPw ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                </div>
              </div>
            </div>
            <div>
              <label className="text-xs text-zinc-500 block mb-1">云端根目录</label>
              <input type="text" value={cfg.rootDir} onChange={e => update({ rootDir: e.target.value })}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200" />
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={handleTest} disabled={testing}
                className="flex items-center justify-center gap-1.5 flex-1 text-xs border border-zinc-700 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 py-1.5 rounded-lg disabled:opacity-50 transition-all font-medium">
                <Zap size={12} /> {testing ? '测试中...' : '测试'}
              </button>
              <button onClick={handleSync} disabled={syncing || !connected}
                className="flex items-center justify-center gap-1.5 flex-1 text-xs bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 text-white py-1.5 rounded-lg disabled:from-zinc-700 disabled:to-zinc-700 transition-all font-medium shadow-lg shadow-indigo-500/20">
                <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} /> {syncing ? '同步中...' : '同步'}
              </button>
            </div>
            {result && (
              <div className={`text-xs p-2 rounded-lg ${
                result.startsWith('✅') ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                  : 'bg-red-500/10 text-red-400 border border-red-500/20'
              }`}>
                {result}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
