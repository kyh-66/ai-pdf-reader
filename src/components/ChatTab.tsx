import { useState, useRef, useEffect } from 'react';
import { useStore } from '../store/useStore';
import * as ai from '../services/ai';
import { ChatMessage } from '../types';
import { cleanText } from '../utils/cleanText';
import { StorageService } from '../services/storage';
import ProviderSwitcher from './ProviderSwitcher';
import { Send, Languages, FileText, Lightbulb, Bot, StickyNote, Network, Gamepad2 } from 'lucide-react';

export default function ChatTab() {
  const { messages, isLoading, sendMessage, currentFile, selectedText,
    clearSelection, settings, addNote, loadMessages, setActiveTab } = useStore();
  const [input, setInput] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [inputHeight, setInputHeight] = useState(100);
  const dragging = useRef(false);
  const dragStartY = useRef(0);
  const dragStartH = useRef(0);

  useEffect(() => { if (selectedText) setInput(cleanText(selectedText)); }, [selectedText]);
  useEffect(() => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; }, [messages]);

  const handleDragStart = (e: React.MouseEvent) => {
    e.preventDefault();
    dragging.current = true;
    dragStartY.current = e.clientY;
    dragStartH.current = inputHeight;
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
  };
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragging.current) return;
      setInputHeight(Math.max(60, Math.min(400, dragStartH.current + (dragStartY.current - e.clientY))));
    };
    const onUp = () => { dragging.current = false; document.body.style.cursor = ''; document.body.style.userSelect = ''; };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, []);

  const doSend = (t: string) => { if (!t.trim() || isLoading) return; sendMessage(t); setInput(''); };
  const handleKeyDown = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(input); } };

  const quickAction = async (action: string) => {
    if (!currentFile || !settings?.providers?.[settings.activeProvider]?.apiKey || !input.trim()) return;
    setActionLoading(action);
    const text = input;
    const pid = crypto.randomUUID();
    const labels: Record<string, string> = { translate: '翻译', summarize: '总结', explain: '解释' };
    const placeholder: ChatMessage = {
      id: pid, fileId: currentFile.id, role: 'assistant',
      content: `**${labels[action]}**\n\n> ${text.slice(0, 300)}\n\n⏳ ${labels[action]}中...`,
      timestamp: Date.now(),
    };
    await StorageService.saveMessage(placeholder);
    loadMessages();

    let result = '', finalLabel = '';
    try {
      switch (action) {
        case 'translate': result = await ai.translate(settings, text); finalLabel = '翻译'; break;
        case 'summarize': result = await ai.summarize(settings, text); finalLabel = '总结'; break;
        case 'explain': result = await ai.explain(settings, text); finalLabel = '解释'; break;
      }
      const finalMsg: ChatMessage = {
        id: pid, fileId: currentFile.id, role: 'assistant',
        content: `**${finalLabel}**\n\n> ${text.slice(0, 500)}\n\n${result}`,
        timestamp: Date.now(),
      };
      await StorageService.saveMessage(finalMsg);
      loadMessages();
    } catch (err: any) {
      const errMsg: ChatMessage = {
        id: pid, fileId: currentFile.id, role: 'assistant',
        content: `❌ ${labels[action]}失败: ${err.message}`, timestamp: Date.now(),
      };
      await StorageService.saveMessage(errMsg);
      loadMessages();
    }
    setActionLoading(null);
  };

  const saveAsNote = async (msg: ChatMessage) => {
    if (!currentFile) return;
    await addNote({ id: crypto.randomUUID(), fileId: currentFile.id, text: msg.content, createdAt: Date.now() });
    setActiveTab('notes');
  };

  const getCitedText = (c: string): string | null => { const m = c.match(/^> (.+)$/m); return m ? m[1] : null; };
  const citeToInput = (c: string) => { const cited = getCitedText(c); if (cited) setInput(cited); inputRef.current?.focus(); };
  const followUp = (c: string) => { setInput(c.replace(/^> .+\n\n/, '').trim()); inputRef.current?.focus(); };

  const actBtns = [
    { key: 'translate', label: '翻译', Icon: Languages, color: 'text-blue-400 bg-blue-500/10 border-blue-500/20 hover:bg-blue-500/20' },
    { key: 'summarize', label: '总结', Icon: FileText, color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20 hover:bg-emerald-500/20' },
    { key: 'explain', label: '解释', Icon: Lightbulb, color: 'text-amber-400 bg-amber-500/10 border-amber-500/20 hover:bg-amber-500/20' },
  ];

  const parseMsg = (c: string) => {
    const labelMatch = c.match(/^\*\*(.+?)\*\*/);
    const label = labelMatch ? labelMatch[1] : '';
    const citeMatch = c.match(/^> (.+)$/m);
    const cited = citeMatch ? citeMatch[1] : '';
    const body = cited ? c.replace(/\*\*.+?\*\*\n\n> .+\n\n/, '') : c.replace(/^\*\*.+?\*\*/, '');
    return { label, cited, body: body.trim() };
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-3 py-2 border-b border-zinc-800">
        <div className="flex gap-1.5">
          {[
            { label: '信息图', Icon: Network, action: () => useStore.getState().fileToInfograph() },
            { label: '闪卡', Icon: Gamepad2, action: () => useStore.getState().fileToGame() },
          ].map((q, i) => (
            <button key={i} onClick={q.action}
              className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-zinc-700 bg-zinc-800/50 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all">
              <q.Icon size={12} /> {q.label}
            </button>
          ))}
        </div>
        {currentFile && <p className="text-xs text-zinc-500 truncate mt-1.5">📄 {currentFile.name}</p>}
      </div>

      {/* Messages */}
      <div ref={listRef} className="flex-1 overflow-y-auto p-3 space-y-3">
        {messages.length === 0 && (
          <div className="text-center text-zinc-500 text-xs mt-10 space-y-1">
            <Bot size={28} className="mx-auto mb-2 opacity-20" />
            <p>选中 PDF 文字自动填入下方输入框</p>
          </div>
        )}
        {messages.map(m => {
          const { label, cited, body } = m.role === 'assistant' ? parseMsg(m.content) : { label: '', cited: '', body: m.content };
          return (
            <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} animate-fade-in`}>
              <div className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-indigo-600 text-white rounded-br-lg shadow-lg shadow-indigo-500/20'
                  : 'bg-zinc-800/80 border border-zinc-700/50 rounded-bl-lg'
              }`}>
                {m.role === 'user' && <div className="whitespace-pre-wrap break-words">{m.content}</div>}
                {m.role === 'assistant' && (
                  <div>
                    {label && !label.startsWith('❌') && !label.startsWith('⏳') && (
                      <div className="text-indigo-400 font-semibold text-xs mb-1.5">{label}</div>
                    )}
                    {label.startsWith('⏳') && <div className="text-zinc-500 italic text-xs">{label}</div>}
                    {label.startsWith('❌') && <div className="text-red-400 text-xs">{m.content}</div>}
                    {cited && !label.startsWith('⏳') && !label.startsWith('❌') && (
                      <div className="bg-zinc-900/50 rounded-xl p-2.5 mb-2 border-l-2 border-indigo-500/50 text-zinc-400 text-xs leading-relaxed">
                        <div className="text-xs text-zinc-500 mb-1 font-medium">📎 原文</div>
                        {cited}
                      </div>
                    )}
                    {body && !label.startsWith('⏳') && !label.startsWith('❌') && (
                      <div className="whitespace-pre-wrap break-words text-zinc-200">{body}</div>
                    )}
                    {!label.startsWith('⏳') && !label.startsWith('❌') && (
                      <div className="mt-2 flex gap-3 flex-wrap border-t border-zinc-700/50 pt-2">
                        {cited && <button onClick={() => citeToInput(m.content)} className="text-xs text-zinc-500 hover:text-indigo-400 transition-colors">📎 引用</button>}
                        <button onClick={() => followUp(m.content)} className="text-xs text-zinc-500 hover:text-indigo-400 transition-colors">🤔 追问</button>
                        <button onClick={() => saveAsNote(m)} className="text-xs text-zinc-500 hover:text-indigo-400 transition-colors">📌 存笔记</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {isLoading && (
          <div className="flex justify-start">
            <div className="bg-zinc-800/80 border border-zinc-700/50 rounded-2xl rounded-bl-lg px-4 py-3">
              <span className="inline-flex gap-1">
                <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" />
                <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '0.15s' }} />
                <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '0.3s' }} />
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Resize handle */}
      <div onMouseDown={handleDragStart} className="h-1 cursor-row-resize hover:bg-indigo-500/30 active:bg-indigo-500/50 transition-colors flex-shrink-0" />

      {/* Input area */}
      <div className="border-t border-zinc-800 flex-shrink-0" style={{ height: inputHeight }}>
        <div className="flex flex-col h-full p-2.5">
          {input.trim() && (
            <div className="flex gap-1.5 mb-2 flex-wrap animate-fade-in">
              {actBtns.map(b => {
                const loading = actionLoading === b.key;
                return (
                  <button key={b.key} onClick={() => !loading && quickAction(b.key)}
                    disabled={loading}
                    className={`flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border transition-all font-medium ${b.color} ${loading ? 'opacity-60 cursor-wait' : ''}`}>
                    {loading ? (
                      <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <b.Icon size={12} />
                    )}
                    {loading ? `${b.label}中...` : b.label}
                  </button>
                );
              })}
              <button onClick={() => doSend(input)}
                className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 hover:bg-indigo-500/30 transition-all font-medium">
                <Bot size={12} /> 提问
              </button>
              <button onClick={() => setInput('')} className="text-xs px-2 py-1 text-zinc-500 hover:text-zinc-300 ml-auto transition-colors">✕</button>
            </div>
          )}
          <div className="flex gap-2 flex-1">
            <textarea ref={inputRef} value={input} onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown} placeholder="选中 PDF 文字自动填入此处..."
              className="flex-1 text-sm bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 resize-none focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-zinc-200 placeholder-zinc-500"
              disabled={isLoading} />
            <button onClick={() => doSend(input)} disabled={!input.trim() || isLoading}
              className="self-end bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 disabled:from-zinc-700 disabled:to-zinc-700 text-white rounded-xl px-3 py-2.5 transition-all shadow-lg shadow-indigo-500/20">
              <Send size={16} />
            </button>
          </div>
        </div>
      </div>
      <ProviderSwitcher />
    </div>
  );
}
