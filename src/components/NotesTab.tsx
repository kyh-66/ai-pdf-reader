import { useStore } from '../store/useStore';
import { Trash2, StickyNote } from 'lucide-react';

export default function NotesTab() {
  const { notes, deleteNote, currentFile } = useStore();

  if (!currentFile) {
    return <div className="text-center text-zinc-500 text-sm mt-10">请先打开一个文件</div>;
  }

  return (
    <div className="p-3 h-full overflow-y-auto">
      {notes.length === 0 && (
        <div className="text-center text-zinc-500 mt-10 space-y-2">
          <StickyNote size={28} className="mx-auto opacity-20" />
          <p className="text-sm">暂无笔记</p>
          <p className="text-xs text-zinc-600">选中 PDF 文本后，点击「加入笔记」</p>
        </div>
      )}
      <div className="space-y-2.5">
        {notes.map(n => (
          <div key={n.id} className="bg-zinc-800/60 rounded-xl p-3.5 border border-zinc-700/50 group hover:border-zinc-600/50 transition-all">
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-zinc-200 whitespace-pre-wrap break-words leading-relaxed">
                  {n.text}
                </p>
                {n.pageNumber && (
                  <p className="text-xs text-zinc-500 mt-1.5">第 {n.pageNumber} 页</p>
                )}
              </div>
              <button
                onClick={() => deleteNote(n.id)}
                className="text-zinc-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all flex-shrink-0"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
