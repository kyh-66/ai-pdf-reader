import { useStore } from '../store/useStore';
import { Columns3, FileText, ChevronLeft, ChevronRight, ZoomOut, ZoomIn, ScanEye, Network, Download } from 'lucide-react';

interface Props {
  onPrev: () => void;
  onNext: () => void;
  onOcr?: () => void;
  ocrLoading?: boolean;
}

export default function PdfToolbar({ onPrev, onNext, onOcr, ocrLoading }: Props) {
  const {
    currentPage, totalPages, setCurrentPage,
    scale, setScale,
    continuousPage, setContinuousPage,
    currentFile,
    fileToInfograph,
  } = useStore();

  return (
    <div className="h-10 bg-zinc-900 border-b border-zinc-800 flex items-center px-3 gap-1.5 shrink-0">
      {/* Mode toggle */}
      <button onClick={() => setContinuousPage(!continuousPage)}
        className={`flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border transition-all font-medium ${
          continuousPage
            ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30'
            : 'border-zinc-700 text-zinc-400 hover:border-zinc-600 hover:text-zinc-300'
        }`}>
        <Columns3 size={13} />
        {continuousPage ? '连续' : '单页'}
      </button>

      <div className="w-px h-4 bg-zinc-700" />

      {/* Pagination */}
      <div className="flex items-center gap-1">
        <button onClick={onPrev} disabled={currentPage <= 1 || continuousPage}
          className="p-1 rounded-lg hover:bg-zinc-800 disabled:opacity-30 text-zinc-400 transition-colors">
          <ChevronLeft size={15} />
        </button>
        {continuousPage ? (
          <span className="text-xs text-zinc-500 min-w-[4rem] text-center font-medium">{totalPages} 页</span>
        ) : (
          <>
            <input type="number" value={currentPage} min={1} max={totalPages}
              onChange={e => setCurrentPage(Math.max(1, Math.min(totalPages, Number(e.target.value) || 1)))}
              className="w-10 text-center text-xs bg-zinc-800 border border-zinc-700 rounded-lg py-1 text-zinc-200 focus:outline-none focus:border-indigo-500" />
            <span className="text-xs text-zinc-500">/ {totalPages}</span>
          </>
        )}
        <button onClick={onNext} disabled={currentPage >= totalPages || continuousPage}
          className="p-1 rounded-lg hover:bg-zinc-800 disabled:opacity-30 text-zinc-400 transition-colors">
          <ChevronRight size={15} />
        </button>
      </div>

      <div className="w-px h-4 bg-zinc-700" />

      {/* Zoom */}
      <div className="flex items-center gap-0.5">
        <button onClick={() => setScale(Math.max(0.4, scale - 0.1))} disabled={scale <= 0.4}
          className="p-1 rounded-lg hover:bg-zinc-800 disabled:opacity-30 text-zinc-400 transition-colors">
          <ZoomOut size={15} />
        </button>
        <span className="text-xs text-zinc-400 min-w-[3rem] text-center font-medium tabular-nums">{Math.round(scale * 100)}%</span>
        <button onClick={() => setScale(Math.min(2.5, scale + 0.1))} disabled={scale >= 2.5}
          className="p-1 rounded-lg hover:bg-zinc-800 disabled:opacity-30 text-zinc-400 transition-colors">
          <ZoomIn size={15} />
        </button>
      </div>

      <div className="w-px h-4 bg-zinc-700" />

      {/* Actions */}
      <button onClick={onOcr} disabled={ocrLoading || !onOcr}
        className="flex items-center gap-1 text-xs px-2.5 py-1 border border-zinc-700 rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-50 transition-all">
        <ScanEye size={13} />
        {ocrLoading ? 'OCR中...' : 'OCR'}
      </button>

      <button onClick={fileToInfograph}
        className="flex items-center gap-1 text-xs px-2.5 py-1 border border-zinc-700 rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all">
        <Network size={13} />
        信息图
      </button>

      {currentFile && (
        <a href={URL.createObjectURL(new Blob([currentFile.data], { type: 'application/pdf' }))}
          download={currentFile.name}
          className="flex items-center gap-1 text-xs px-2.5 py-1 border border-zinc-700 rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all">
          <Download size={13} />
        </a>
      )}
    </div>
  );
}
