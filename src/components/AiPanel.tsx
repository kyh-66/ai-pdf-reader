import { useStore } from '../store/useStore';
import ChatTab from './ChatTab';
import NotesTab from './NotesTab';
import FlashcardTab from './FlashcardTab';
import QuizTab from './QuizTab';
import { MessageCircle, StickyNote, Layers, ClipboardCheck, Settings } from 'lucide-react';

const TABS: { key: string; label: string; Icon: any }[] = [
  { key: 'chat', label: '聊天', Icon: MessageCircle },
  { key: 'notes', label: '笔记', Icon: StickyNote },
  { key: 'flashcards', label: '闪卡', Icon: Layers },
  { key: 'quiz', label: '测验', Icon: ClipboardCheck },
];

const PROVIDER_LABEL: Record<string, string> = {
  openai: 'OpenAI', deepseek: 'DeepSeek', moonshot: 'Moonshot',
  tongyi: '通义千问', gemini: 'Gemini', ollama: 'Ollama',
};

export default function AiPanel() {
  const { activeTab, setActiveTab, currentFile, notes, settings, openSettings } = useStore();

  return (
    <div className="h-full bg-zinc-900 border-l border-zinc-800 flex flex-col">
      {/* Header */}
      <div className="border-b border-zinc-800 shrink-0">
        {!settings?.providers?.[settings.activeProvider]?.apiKey ? (
          <div className="bg-amber-500/10 px-4 py-2.5 flex items-center justify-between border-b border-amber-500/20">
            <span className="text-xs text-amber-400 font-medium">⚠️ 请先配置 API</span>
            <button onClick={openSettings}
              className="text-xs bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 rounded-lg transition-colors font-medium">去设置</button>
          </div>
        ) : (
          <div className="px-3 py-2 flex items-center justify-between border-b border-zinc-800">
            <span className="text-xs text-zinc-500 truncate">
              {PROVIDER_LABEL[settings.activeProvider] || settings.activeProvider} · {settings.providers?.[settings.activeProvider]?.model || '?'}
            </span>
            <button onClick={openSettings} className="text-zinc-500 hover:text-zinc-300 transition-colors">
              <Settings size={14} />
            </button>
          </div>
        )}
        {/* Tabs */}
        <div className="flex px-3 pt-2 gap-0.5">
          {TABS.map(tab => {
            const isActive = activeTab === tab.key;
            const Icon = tab.Icon;
            return (
              <button key={tab.key}
                onClick={() => setActiveTab(tab.key as any)}
                className={`relative flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-t-lg transition-all ${
                  isActive
                    ? 'text-indigo-400 bg-zinc-950'
                    : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/50'
                }`}>
                <Icon size={13} />
                <span>{tab.label}</span>
                {isActive && <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-indigo-400 rounded-full" />}
                {tab.key === 'notes' && notes.length > 0 && (
                  <span className="bg-indigo-500 text-white text-[10px] rounded-full px-1.5 min-w-[18px] text-center leading-4">{notes.length}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-hidden">
        {!currentFile ? (
          <div className="text-center text-zinc-500 text-sm mt-10">
            <p>选择一个文件开始</p>
          </div>
        ) : (
          <>
            {activeTab === 'chat' && <ChatTab />}
            {activeTab === 'notes' && <NotesTab />}
            {activeTab === 'flashcards' && <FlashcardTab />}
            {activeTab === 'quiz' && <QuizTab />}
          </>
        )}
      </div>
    </div>
  );
}
