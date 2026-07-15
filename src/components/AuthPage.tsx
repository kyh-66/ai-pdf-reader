import { useState, useEffect } from 'react';
import { signIn, signUp, getServerUrl, saveServerConfig, isServerConfigured } from '../services/api';
import { X, Server, ChevronDown, ChevronUp, Save } from 'lucide-react';

type Mode = 'login' | 'register';

interface Props {
  onClose: () => void;
}

export default function AuthPage({ onClose }: Props) {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');

  const [showConfig, setShowConfig] = useState(false);
  const [serverUrl, setServerUrl] = useState('');
  const [cfgSave, setCfgSave] = useState('');

  useEffect(() => {
    setServerUrl(getServerUrl());
    if (!isServerConfigured()) setShowConfig(true);
  }, []);

  const reset = () => { setError(''); setSuccess(''); };

  const handleSaveConfig = () => {
    if (!serverUrl.trim()) { setCfgSave('请填写服务器地址'); return; }
    saveServerConfig({ url: serverUrl.trim() });
    setCfgSave('✅ 配置已保存');
    setTimeout(() => setCfgSave(''), 2000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    reset();
    if (!isServerConfigured()) { setError('请先配置服务器地址'); setShowConfig(true); return; }
    if (!email.trim() || !password) { setError('请填写邮箱和密码'); return; }
    if (password.length < 6) { setError('密码至少 6 位'); return; }
    if (mode === 'register' && password !== confirmPw) { setError('两次密码不一致'); return; }

    setLoading(true);
    try {
      if (mode === 'register') {
        await signUp(email.trim(), password);
        setSuccess('注册成功！请检查邮箱确认链接（或直接登录）');
      } else {
        await signIn(email.trim(), password);
        setSuccess('登录成功');
        setTimeout(onClose, 500);
      }
    } catch (err: any) {
      const msg = err.message || '操作失败';
      if (msg.includes('Invalid login')) setError('邮箱或密码错误');
      else if (msg.includes('already registered')) setError('该邮箱已注册，请直接登录');
      else setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center">
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl shadow-black/50 w-[400px] max-h-[90vh] overflow-y-auto p-6 mx-4 animate-fade-in">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-zinc-100">
            {mode === 'login' ? '🔑 登录' : '📝 注册'}
          </h2>
          <button onClick={onClose} className="text-zinc-500 hover:text-zinc-300 transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* Server Config */}
        <div className="mb-4 border border-zinc-700 rounded-xl overflow-hidden">
          <button
            onClick={() => setShowConfig(!showConfig)}
            className="w-full flex items-center justify-between px-3 py-2 bg-zinc-800 text-sm font-medium text-zinc-400 hover:bg-zinc-800/70 transition-colors"
          >
            <span className="flex items-center gap-1.5">
              <Server size={14} />
              服务器地址
              {isServerConfigured() ? <span className="text-emerald-400 ml-1">✅</span> : <span className="text-red-400 ml-1">⚠️ 未配置</span>}
            </span>
            {showConfig ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {showConfig && (
            <div className="p-3 space-y-2 bg-zinc-900">
              <div>
                <label className="text-xs text-zinc-500 block mb-1">服务器地址</label>
                <input
                  type="text" value={serverUrl} onChange={e => setServerUrl(e.target.value)}
                  placeholder="http://localhost:3000"
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="flex items-center justify-between">
                <button onClick={handleSaveConfig}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-gradient-to-r from-indigo-500 to-indigo-600 text-white hover:from-indigo-600 hover:to-indigo-700 transition-all font-medium shadow-lg shadow-indigo-500/20">
                  <Save size={12} /> 保存地址
                </button>
                {cfgSave && (
                  <span className={`text-xs ${cfgSave.startsWith('✅') ? 'text-emerald-400' : 'text-red-400'}`}>
                    {cfgSave}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-500 leading-relaxed">
                在服务器上启动 <code className="bg-zinc-800 px-1.5 py-0.5 rounded text-indigo-400">node index.js</code> 后，把地址填到这里
              </p>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex mb-4 border-b border-zinc-700">
          <button
            onClick={() => { setMode('login'); reset(); }}
            className={`flex-1 pb-2.5 text-sm font-medium transition-colors ${
              mode === 'login' ? 'text-indigo-400 border-b-2 border-indigo-400' : 'text-zinc-500 hover:text-zinc-300'
            }`}>
            登录
          </button>
          <button
            onClick={() => { setMode('register'); reset(); }}
            className={`flex-1 pb-2.5 text-sm font-medium transition-colors ${
              mode === 'register' ? 'text-indigo-400 border-b-2 border-indigo-400' : 'text-zinc-500 hover:text-zinc-300'
            }`}>
            注册
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="text-sm font-medium text-zinc-300 block mb-1">邮箱</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)}
              placeholder="your@email.com"
              className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500" autoFocus />
          </div>
          <div>
            <label className="text-sm font-medium text-zinc-300 block mb-1">密码</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)}
              placeholder={mode === 'register' ? '至少 6 位' : '输入密码'}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500" />
          </div>
          {mode === 'register' && (
            <div>
              <label className="text-sm font-medium text-zinc-300 block mb-1">确认密码</label>
              <input type="password" value={confirmPw} onChange={e => setConfirmPw(e.target.value)}
                placeholder="再次输入密码"
                className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500" />
            </div>
          )}
          {error && (
            <div className="text-sm p-3 rounded-xl bg-red-500/10 text-red-400 border border-red-500/20">{error}</div>
          )}
          {success && (
            <div className="text-sm p-3 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">{success}</div>
          )}
          <button type="submit" disabled={loading}
            className="w-full bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 disabled:from-zinc-600 disabled:to-zinc-600 text-white py-2.5 rounded-xl text-sm font-medium transition-all shadow-lg shadow-indigo-500/20">
            {loading ? '处理中...' : mode === 'login' ? '登录' : '注册'}
          </button>
        </form>

        <p className="text-xs text-zinc-500 text-center mt-4">
          {mode === 'login' ? (
            <>没有账号？<button onClick={() => { setMode('register'); reset(); }} className="text-indigo-400 hover:text-indigo-300 font-medium transition-colors">立即注册</button></>
          ) : (
            <>已有账号？<button onClick={() => { setMode('login'); reset(); }} className="text-indigo-400 hover:text-indigo-300 font-medium transition-colors">去登录</button></>
          )}
        </p>
      </div>
    </div>
  );
}
