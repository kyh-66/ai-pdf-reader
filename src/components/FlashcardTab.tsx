import { useState } from 'react';
import { useStore } from '../store/useStore';
import { Layers, RefreshCw } from 'lucide-react';

export default function FlashcardTab() {
  const { flashcards, fcLoading, generateFlashcards, currentFile } = useStore();
  const [flipId, setFlipId] = useState<string | null>(null);

  if (!currentFile) {
    return <div className="text-center text-zinc-500 text-sm mt-10">请先打开一个文件</div>;
  }

  return (
    <div className="p-3 h-full overflow-y-auto">
      {flashcards.length === 0 && !fcLoading && (
        <div className="text-center text-zinc-500 mt-10 space-y-3">
          <Layers size={28} className="mx-auto opacity-20" />
          <p className="text-sm">暂无闪卡</p>
          <button
            onClick={generateFlashcards}
            className="bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 text-white px-4 py-2 rounded-xl text-sm font-medium transition-all shadow-lg shadow-indigo-500/20"
          >
            🪄 从文档生成闪卡
          </button>
        </div>
      )}

      {fcLoading && (
        <div className="text-center text-zinc-500 text-sm mt-10">
          <div className="w-8 h-8 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          生成闪卡中...
        </div>
      )}

      <div className="space-y-3">
        {flashcards.map(fc => {
          const isFlipped = flipId === fc.id;
          return (
            <div
              key={fc.id}
              onClick={() => setFlipId(isFlipped ? null : fc.id)}
              className={`relative rounded-2xl border p-5 cursor-pointer transition-all min-h-[100px] flex items-center ${
                isFlipped
                  ? 'bg-emerald-500/10 border-emerald-500/30 shadow-lg shadow-emerald-500/10'
                  : 'bg-zinc-800/60 border-zinc-700/50 hover:border-zinc-600 hover:shadow-lg hover:shadow-black/20'
              }`}
            >
              <div className="w-full text-center">
                {isFlipped ? (
                  <div className="animate-fade-in">
                    <p className="text-xs text-emerald-400 font-medium mb-2">— 答案 —</p>
                    <p className="text-sm text-emerald-300 leading-relaxed">{fc.answer}</p>
                  </div>
                ) : (
                  <div>
                    <p className="text-xs text-zinc-500 font-medium mb-2">— 题目 —</p>
                    <p className="text-sm text-zinc-200 font-medium">{fc.question}</p>
                    <p className="text-xs text-zinc-600 mt-3">点击翻转</p>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {flashcards.length > 0 && (
        <div className="mt-4 flex justify-center">
          <button
            onClick={generateFlashcards}
            className="flex items-center gap-1.5 border border-zinc-700 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 px-4 py-2 rounded-xl text-sm transition-all"
          >
            <RefreshCw size={13} /> 重新生成
          </button>
        </div>
      )}
    </div>
  );
}
