import { useState, useEffect, useRef, useCallback } from 'react';
import { useStore } from '../store/useStore';
import * as ai from '../services/ai';
import { cleanText } from '../utils/cleanText';
import { Languages, FileText, Lightbulb, StickyNote, Bot, X } from 'lucide-react';

interface Props {
  text: string;
  anchorX: number;
  anchorY: number;
  onClose: () => void;
}

type Action = 'translate' | 'summarize' | 'explain' | 'addnote' | 'ask';

export default function FloatingMenu({ text, anchorX, anchorY, onClose }: Props) {
  const { currentFileId, settings, addNote, setActiveTab } = useStore();
  const [actionLoading, setActionLoading] = useState<Action | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [showMore, setShowMore] = useState(false);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const tw = Math.max(240, Math.min(380, bar.offsetWidth));
    const th = bar.offsetHeight || 42;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 8;
    const pad = 8;

    let top = anchorY - th - gap;
    if (top < pad) top = anchorY + gap;
    if (top + th + pad > vh) top = vh - th - pad;

    let left = anchorX - tw / 2;
    left = Math.max(pad, Math.min(left, vw - tw - pad));

    setPos({ left, top });
    bar.style.visibility = 'visible';
  }, [anchorX, anchorY]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  const clean = cleanText(text);

  const runAction = useCallback(async (action: Action) => {
    if (!currentFileId || !settings?.providers?.[settings.activeProvider]?.apiKey) return;
    setActionLoading(action);
    try {
      const s = settings;
      let result = '', label = '';
      switch (action) {
        case 'translate':
          result = await ai.translate(s, clean);
          label = '翻译';
          break;
        case 'summarize':
          result = await ai.summarize(s, clean);
          label = '总结';
          break;
        case 'explain':
          result = await ai.explain(s, clean);
          label = '解释';
          break;
        case 'addnote': {
          const note = { id: crypto.randomUUID(), fileId: currentFileId, text: clean, createdAt: Date.now() };
          await addNote(note as any);
          setActiveTab('notes');
          setActionLoading(null);
          onClose();
          return;
        }
        case 'ask': {
          useStore.getState().sendMessage(clean);
          setActionLoading(null);
          onClose();
          return;
        }
      }
      if (result && label) {
        const { StorageService } = await import('../services/storage');
        const msg = { id: crypto.randomUUID(), fileId: currentFileId, role: 'assistant' as const, content: `**${label}**\n> ${clean.slice(0, 500)}\n\n${result}`, timestamp: Date.now() };
        await StorageService.saveMessage(msg as any);
        useStore.getState().loadMessages();
      }
    } catch (err: any) { console.error(err); }
    setActionLoading(null);
    onClose();
  }, [currentFileId, settings, clean, addNote, setActiveTab, onClose]);

  const mainBtns: { key: Action; Icon: any; label: string }[] = [
    { key: 'translate', Icon: Languages, label: '翻译' },
    { key: 'summarize', Icon: FileText, label: '总结' },
    { key: 'explain', Icon: Lightbulb, label: '解释' },
  ];

  return (
    <>
      <div className="fixed inset-0" style={{ zIndex: 2147483646 }}
        onPointerDown={(e) => { if (!barRef.current?.contains(e.target as Node)) onClose(); }} />
      <div
        ref={barRef}
        style={{
          position: 'fixed', zIndex: 2147483647, visibility: 'hidden',
          left: pos?.left ?? 0, top: pos?.top ?? 0,
          padding: '4px 8px',
          background: 'rgba(24,24,27,0.95)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: '1px solid rgba(63,63,70,0.8)',
          borderRadius: 12,
          boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
          display: 'flex', alignItems: 'center', gap: 2,
          whiteSpace: 'nowrap',
          fontFamily: '-apple-system,BlinkMacSystemFont,sans-serif',
          fontSize: 13, userSelect: 'none',
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {mainBtns.map((b) => {
          const loading = actionLoading === b.key;
          const Icon = b.Icon;
          return (
            <button
              key={b.key}
              onClick={() => runAction(b.key)}
              disabled={loading}
              className="flex items-center gap-1.5 h-8 px-3 rounded-lg text-sm font-medium transition-colors text-zinc-300 hover:bg-zinc-700 disabled:opacity-50 disabled:cursor-wait"
            >
              <Icon size={14} />
              {loading ? `${b.label}中...` : b.label}
            </button>
          );
        })}

        {/* More */}
        <div className="relative" onMouseEnter={() => setShowMore(true)} onMouseLeave={() => setShowMore(false)}>
          <button className="flex items-center justify-center h-8 w-8 rounded-lg text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200 transition-colors text-base">
            ⋯
          </button>
          {showMore && (
            <div className="absolute bottom-full right-0 mb-1 bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl shadow-black/50 p-1 flex flex-col gap-0.5 z-[2147483647]">
              <button onClick={() => { setShowMore(false); runAction('addnote'); }}
                className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-zinc-800 text-zinc-300 text-sm transition-colors whitespace-nowrap">
                <StickyNote size={14} /> 加入笔记
              </button>
              <button onClick={() => { setShowMore(false); runAction('ask'); }}
                className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-zinc-800 text-zinc-300 text-sm transition-colors whitespace-nowrap">
                <Bot size={14} /> 向 AI 提问
              </button>
            </div>
          )}
        </div>

        {/* Separator + close */}
        <div className="w-px h-5 bg-zinc-700 mx-1 flex-shrink-0" />
        <button onClick={onClose}
          className="flex items-center justify-center h-7 w-7 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-700 transition-colors"
          title="关闭 (Esc)">
          <X size={16} />
        </button>
      </div>
    </>
  );
}
