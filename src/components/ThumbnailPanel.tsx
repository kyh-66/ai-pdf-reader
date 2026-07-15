interface Props {
  pageCount: number;
  currentPage: number;
  onPageClick: (page: number) => void;
}

export default function ThumbnailPanel({ pageCount, currentPage, onPageClick }: Props) {
  return (
    <div className="w-16 min-w-[64px] h-full bg-zinc-900 border-r border-zinc-800 overflow-y-auto p-1.5 space-y-1.5">
      {Array.from({ length: pageCount }, (_, i) => i + 1).map(p => (
        <div
          key={p}
          onClick={() => onPageClick(p)}
          className={`
            w-full aspect-[3/4] rounded-lg border cursor-pointer flex items-center justify-center
            transition-all text-xs font-semibold
            ${currentPage === p
              ? 'border-indigo-400 bg-indigo-500/10 text-indigo-300 shadow-[0_0_12px_rgba(99,102,241,0.15)]'
              : 'border-zinc-700/50 bg-zinc-800/50 text-zinc-500 hover:border-zinc-600 hover:text-zinc-300'}
          `}
        >
          {p}
        </div>
      ))}
    </div>
  );
}
