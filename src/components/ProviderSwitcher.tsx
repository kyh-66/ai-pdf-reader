import { useStore } from '../store/useStore';
import { PROVIDER_DEFAULTS, ProviderId, PROVIDER_LIST } from '../types';

const PROVIDER_LABEL: Record<string, string> = {
  openai: 'OpenAI', deepseek: 'DeepSeek', moonshot: 'Moonshot',
  tongyi: '通义千问', gemini: 'Gemini', ollama: 'Ollama',
};

export default function ProviderSwitcher() {
  const { settings, switchProvider } = useStore();

  if (!settings?.providers) return null;

  const configured = PROVIDER_LIST.filter(
    id => settings.providers![id]?.apiKey?.trim(),
  );

  if (configured.length < 2) return null;

  return (
    <div className="border-t border-zinc-800 px-2 py-1.5">
      <div className="flex gap-1 items-center flex-wrap">
        {configured.map(id => {
          const active = id === settings.activeProvider;
          const model = settings.providers![id]?.model || PROVIDER_DEFAULTS[id]?.model || '?';
          const label = PROVIDER_LABEL[id] || id;
          return (
            <button
              key={id}
              onClick={() => switchProvider(id)}
              title={`${label} — ${model}`}
              className={`text-xs px-2.5 py-1 rounded-full border transition-all font-medium ${
                active
                  ? 'bg-gradient-to-r from-indigo-500 to-indigo-600 text-white border-transparent shadow-lg shadow-indigo-500/20'
                  : 'border-zinc-700 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200 hover:bg-zinc-800'
              }`}>
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
