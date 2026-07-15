import { useState, useEffect } from 'react';
import { useStore } from '../store/useStore';
import { AppSettings, ProviderConfig, PROVIDER_DEFAULTS, ProviderId } from '../types';
import { testConnection } from '../services/ai';
import { fetchModels, normalizeGeminiBaseUrl } from '../services/gemini';
import { X, Eye, EyeOff, Zap, Save, RefreshCw } from 'lucide-react';

const PROVIDER_BTNS: { id: ProviderId; label: string }[] = [
  { id: 'openai',   label: 'OpenAI' },
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'moonshot', label: 'Moonshot' },
  { id: 'tongyi',   label: '通义千问' },
  { id: 'gemini',   label: 'Gemini' },
  { id: 'ollama',   label: 'Ollama' },
];

const PREFERRED_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-flash-latest'];

function emptyProviderConfig(id: string): ProviderConfig {
  const def = PROVIDER_DEFAULTS[id];
  return { apiKey: '', apiEndpoint: def.endpoint, model: def.model };
}

export default function SettingsPanel() {
  const { settings, isSettingsOpen, saveSettings, closeSettings } = useStore();

  const [activeProvider, setActiveProvider] = useState<ProviderId>('gemini');
  const [providers, setProviders] = useState<Record<string, ProviderConfig>>({});
  const [maxTokens, setMaxTokens] = useState(4096);
  const [temperature, setTemperature] = useState(0.3);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [geminiModels, setGeminiModels] = useState<{ value: string; label: string }[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);

  useEffect(() => {
    if (settings) {
      setActiveProvider((settings.activeProvider || 'gemini') as ProviderId);
      setProviders(settings.providers || {});
      setMaxTokens(settings.maxTokens || 4096);
      setTemperature(settings.temperature ?? 0.3);
      setSystemPrompt(settings.systemPrompt || '');
    } else {
      setActiveProvider('gemini');
      setProviders({});
      setMaxTokens(4096);
      setTemperature(0.3);
      setSystemPrompt('');
    }
  }, [settings, isSettingsOpen]);

  const current = providers[activeProvider] || emptyProviderConfig(activeProvider);

  const updateCurrent = (patch: Partial<ProviderConfig>) => {
    setProviders(prev => ({
      ...prev,
      [activeProvider]: { ...(prev[activeProvider] || emptyProviderConfig(activeProvider)), ...patch },
    }));
    setTestResult(null);
  };

  const handleProviderSelect = (id: ProviderId) => {
    setActiveProvider(id);
    if (!providers[id]) setProviders(prev => ({ ...prev, [id]: emptyProviderConfig(id) }));
    setGeminiModels([]);
    setTestResult(null);
  };

  const buildSettings = (): AppSettings => ({
    activeProvider,
    providers: { ...providers, [activeProvider]: providers[activeProvider] || emptyProviderConfig(activeProvider) },
    maxTokens, temperature, systemPrompt,
  });

  const handleSave = () => {
    const p = providers[activeProvider];
    if (!p?.apiKey?.trim()) { setTestResult('⚠️ 请填写当前提供商的 API Key'); return; }
    saveSettings(buildSettings());
    setTestResult('✅ 设置已保存');
  };

  const handleFetchModels = async () => {
    const p = providers['gemini'];
    if (!p?.apiKey?.trim()) { setTestResult('⚠️ 请先填写 Gemini 的 API Key'); return; }
    setFetchingModels(true); setTestResult(null);
    try {
      const baseUrl = normalizeGeminiBaseUrl(p.apiEndpoint);
      const models = await fetchModels(baseUrl, p.apiKey.trim());
      if (models.length === 0) { setTestResult('API 连通，但无可用的 generateContent 模型'); setGeminiModels([]); return; }
      setGeminiModels(models.map(m => ({ value: m.name, label: m.displayName })));
      const curModel = (providers['gemini']?.model || '').trim().replace(/^models\//, '');
      const availableNames = models.map(m => m.name);
      if (!curModel || !availableNames.includes(curModel)) {
        const preferred = PREFERRED_MODELS.find(n => availableNames.includes(n));
        const fallback = models.find(m => m.name.includes('flash') && !m.name.includes('image') && !m.name.includes('tts'))?.name;
        updateCurrent({ model: preferred || fallback || models[0].name });
      }
      setTestResult(`✅ 获取到 ${models.length} 个可用模型`);
    } catch (err: any) { setTestResult(`❌ 获取模型列表失败: ${err.message}`); }
    finally { setFetchingModels(false); }
  };

  const handleTest = async () => {
    const p = providers[activeProvider];
    if (!p?.apiKey?.trim()) { setTestResult('⚠️ 请填写 API Key'); return; }
    setTesting(true); setTestResult(null);
    try {
      const configToTest: AppSettings = { activeProvider, providers: { ...providers, [activeProvider]: providers[activeProvider] || emptyProviderConfig(activeProvider) }, maxTokens, temperature, systemPrompt };
      const result = await testConnection(configToTest);
      setTestResult(result);
    } catch (err: any) { setTestResult(`❌ 连接失败: ${err.message}`); }
    finally { setTesting(false); }
  };

  if (!isSettingsOpen) return null;

  const isGemini = activeProvider === 'gemini';

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center">
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl shadow-black/50 w-[560px] max-h-[90vh] overflow-y-auto p-6 mx-4 animate-fade-in">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-base font-bold text-zinc-100 flex items-center gap-2">
            <Zap size={18} className="text-indigo-400" /> API 设置
          </h2>
          <button onClick={closeSettings} className="text-zinc-500 hover:text-zinc-300 transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* Provider */}
        <div className="mb-4">
          <label className="text-sm font-medium text-zinc-300 block mb-2">API 提供商</label>
          <div className="grid grid-cols-3 gap-2">
            {PROVIDER_BTNS.map(btn => {
              const hasKey = !!providers[btn.id]?.apiKey;
              return (
                <button key={btn.id}
                  onClick={() => handleProviderSelect(btn.id)}
                  className={`text-xs px-3 py-2.5 rounded-xl border transition-all font-medium ${
                    activeProvider === btn.id
                      ? 'bg-gradient-to-r from-indigo-500 to-indigo-600 text-white border-transparent shadow-lg shadow-indigo-500/20'
                      : 'border-zinc-700 text-zinc-400 hover:border-zinc-600 hover:bg-zinc-800'
                  }`}>
                  {btn.label}
                  {hasKey && <span className="absolute top-0.5 right-0.5 w-2 h-2 bg-emerald-400 rounded-full shadow-lg shadow-emerald-400/50" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Endpoint */}
        <div className="mb-3">
          <label className="text-sm font-medium text-zinc-300 block mb-1">API 地址</label>
          <input type="url" value={current.apiEndpoint}
            onChange={e => updateCurrent({ apiEndpoint: e.target.value })}
            className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500" />
        </div>

        {/* API Key */}
        <div className="mb-3">
          <label className="text-sm font-medium text-zinc-300 block mb-1">
            API Key <span className="text-zinc-500 font-normal">（当前提供商使用）</span>
          </label>
          <div className="relative">
            <input type={showKey ? 'text' : 'password'} value={current.apiKey}
              onChange={e => updateCurrent({ apiKey: e.target.value })}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 pr-10 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500" />
            <button onClick={() => setShowKey(!showKey)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 transition-colors">
              {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        {/* Model */}
        <div className="flex gap-3 mb-3">
          <div className="flex-1">
            <label className="text-sm font-medium text-zinc-300 block mb-1">模型</label>
            {isGemini && geminiModels.length > 0 ? (
              <select value={current.model}
                onChange={e => updateCurrent({ model: e.target.value })}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500">
                {geminiModels.map(m => (
                  <option key={m.value} value={m.value}>{m.label} ({m.value})</option>
                ))}
              </select>
            ) : (
              <input type="text" value={current.model}
                onChange={e => updateCurrent({ model: e.target.value })}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500" />
            )}
            {isGemini && (
              <button onClick={handleFetchModels} disabled={fetchingModels}
                className="mt-1.5 text-xs text-indigo-400 hover:text-indigo-300 disabled:opacity-50 flex items-center gap-1 transition-colors">
                <RefreshCw size={11} className={fetchingModels ? 'animate-spin' : ''} />
                {fetchingModels ? '获取中...' : geminiModels.length > 0 ? '刷新模型列表' : '获取可用模型'}
              </button>
            )}
          </div>
          <div className="w-28">
            <label className="text-sm font-medium text-zinc-300 block mb-1">Max Tokens</label>
            <input type="number" value={maxTokens} onChange={e => setMaxTokens(Number(e.target.value))}
              min={1} max={1000000}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500" />
          </div>
        </div>

        {/* Temperature */}
        <div className="mb-3">
          <label className="text-sm font-medium text-zinc-300 block mb-1">温度: {temperature.toFixed(1)}</label>
          <input type="range" value={temperature} onChange={e => setTemperature(Number(e.target.value))}
            min={0} max={2} step={0.1} className="w-full accent-indigo-500" />
        </div>

        {/* System Prompt */}
        <div className="mb-4">
          <label className="text-sm font-medium text-zinc-300 block mb-1">System Prompt</label>
          <textarea value={systemPrompt} onChange={e => setSystemPrompt(e.target.value)}
            rows={3} className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-200 resize-none focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500" />
        </div>

        {/* Result */}
        {testResult && (
          <div className={`mb-4 p-3 rounded-xl text-sm whitespace-pre-wrap ${
            testResult.startsWith('✅') ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
              : testResult.startsWith('❌') ? 'bg-red-500/10 text-red-400 border border-red-500/20'
              : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
          }`}>
            {testResult}
          </div>
        )}

        {/* Buttons */}
        <div className="flex gap-2">
          <button onClick={handleTest} disabled={testing}
            className="flex items-center justify-center gap-1.5 flex-1 border border-zinc-700 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 py-2.5 rounded-xl text-sm disabled:opacity-50 transition-all font-medium">
            <Zap size={14} /> {testing ? '测试中...' : '测试连接'}
          </button>
          <button onClick={handleSave}
            className="flex items-center justify-center gap-1.5 flex-[2] bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 text-white py-2.5 rounded-xl text-sm transition-all shadow-lg shadow-indigo-500/20 font-medium">
            <Save size={14} /> 保存设置
          </button>
        </div>
      </div>
    </div>
  );
}
