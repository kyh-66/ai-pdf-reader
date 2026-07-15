import { useEffect, useState, useRef } from 'react';
import { useStore } from './store/useStore';
import FilePanel from './components/FilePanel';
import PdfViewer from './components/PdfViewer';
import AiPanel from './components/AiPanel';
import SettingsPanel from './components/SettingsPanel';
import AuthPage from './components/AuthPage';
import WebDavMenu from './components/WebDavMenu';
import ResizableLayout from './components/ResizableLayout';
import { BookOpen, User, ChevronDown, Cloud, Upload, Download, LogOut, Settings } from 'lucide-react';

function UserMenu() {
  const { serverUser, signOut, syncToServer, restoreFromServer, loadFiles, openSettings } = useStore();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const doSync = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await syncToServer();
      setMsg(`已备份 ${r.uploaded} 个${r.failed ? `，${r.failed} 个失败` : ''}`);
    } catch (e: any) { setMsg('❌ ' + e.message); }
    setBusy(false);
  };

  const doRestore = async () => {
    setBusy(true); setMsg('');
    try {
      const n = await restoreFromServer();
      if (n > 0) { await loadFiles(); setMsg(`已恢复 ${n} 个文件`); }
      else setMsg('没有需要恢复的文件');
    } catch (e: any) { setMsg('❌ ' + e.message); }
    setBusy(false);
  };

  if (!serverUser) return null;
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg hover:bg-zinc-800 transition-colors text-zinc-300"
      >
        <User size={14} />
        <span className="truncate max-w-[120px]">{serverUser.email}</span>
        <ChevronDown size={12} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl shadow-black/40 py-1 z-50 min-w-[200px] animate-fade-in">
          <button onClick={doSync} disabled={busy}
            className="w-full text-left px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-50 flex items-center gap-2 transition-colors">
            <Upload size={13} /> 备份到云端
          </button>
          <button onClick={doRestore} disabled={busy}
            className="w-full text-left px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-50 flex items-center gap-2 transition-colors">
            <Download size={13} /> 从云端恢复
          </button>
          <div className="border-t border-zinc-800 my-1" />
          <button onClick={openSettings}
            className="w-full text-left px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-800 flex items-center gap-2 transition-colors">
            <Settings size={13} /> 设置
          </button>
          <button onClick={() => signOut()}
            className="w-full text-left px-3 py-2 text-xs text-zinc-500 hover:text-red-400 hover:bg-zinc-800 flex items-center gap-2 transition-colors">
            <LogOut size={13} /> 退出登录
          </button>
          {msg && <div className="px-3 py-2 text-xs text-zinc-400 border-t border-zinc-800">{msg}</div>}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const { loadFiles, loadSettings, initServer, isAuthOpen, closeAuth,
    serverUser, openAuth } = useStore();

  useEffect(() => {
    loadSettings();
    loadFiles();
    useStore.getState().loadFolders();
    initServer();
  }, []);

  return (
    <div className="h-screen flex flex-col bg-zinc-950">
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-800 shrink-0 bg-zinc-950">
        <div className="flex items-center gap-2">
          <BookOpen size={18} className="text-indigo-400" />
          <span className="text-sm font-semibold text-gradient">AI PDF Reader</span>
        </div>
        <div className="flex items-center gap-1.5">
          <WebDavMenu />
          {serverUser ? (
            <UserMenu />
          ) : (
            <button
              onClick={openAuth}
              className="text-xs px-3 py-1.5 rounded-lg bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 text-white font-medium transition-all shadow-lg shadow-indigo-500/20"
            >
              登录
            </button>
          )}
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 min-h-0">
        <ResizableLayout defaultWidths={[260, 380]} minWidths={[200, 300]}>
          <FilePanel />
          <PdfViewer />
          <AiPanel />
        </ResizableLayout>
      </div>

      <SettingsPanel />
      {isAuthOpen && <AuthPage onClose={closeAuth} />}
    </div>
  );
}
