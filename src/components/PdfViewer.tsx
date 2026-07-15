import { useRef, useState, useEffect, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { TextLayerBuilder } from 'pdfjs-dist/web/pdf_viewer.mjs';
import { useStore } from '../store/useStore';
import PdfToolbar from './PdfToolbar';
import ThumbnailPanel from './ThumbnailPanel';
import FloatingMenu from './FloatingMenu';
import { ChatMessage } from '../types';
import { cleanText } from '../utils/cleanText';
import { getFilteredRects, getBestAnchor } from '../utils/selectionController';

pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('pdf.worker.min.mjs');

// ─── Page renderer with loading state ─────────────
function PdfPage({ pdf, pageNum, scale, onRendered }: {
  pdf: pdfjsLib.PDFDocumentProxy;
  pageNum: number;
  scale: number;
  onRendered?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'loading' | 'done' | 'error'>('loading');
  const lastKey = useRef('');

  useEffect(() => {
    // Skip strict-mode double render & same-key re-renders
    const key = `${pageNum}-${scale}`;
    if (lastKey.current === key) return;
    lastKey.current = key;
    let cancelled = false;

    (async () => {
      const canvas = canvasRef.current;
      if (!canvas) { setStatus('error'); return; }

      // Reset canvas context for re-render (scale might have changed)
      const dpr = window.devicePixelRatio || 1;

      try {
        const page = await pdf.getPage(pageNum);
        if (cancelled) return;
        const viewport = page.getViewport({ scale });
        const cssW = viewport.width, cssH = viewport.height;

        canvas.width = cssW * dpr;
        canvas.height = cssH * dpr;
        canvas.style.width = `${cssW}px`;
        canvas.style.height = `${cssH}px`;
        const ctx = canvas.getContext('2d');
        if (!ctx || cancelled) { setStatus('error'); return; }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        await page.render({ canvasContext: ctx, viewport }).promise;
        if (cancelled) return;

        // ── Text layer overlay ──────────────────────
        // Remove old text layer before creating new one
        const old = containerRef.current?.querySelector('.textLayer');
        if (old) old.remove();

        try {
          const tlb = new TextLayerBuilder({ pdfPage: page });
          const div = tlb.div;
          // pdfjs uses calc(var(--scale-factor)*...) for dimensions — must set this CSS var
          div.style.setProperty('--scale-factor', String(scale));
          div.style.position = 'absolute';
          div.style.left = '0';
          div.style.top = '0';
          div.style.zIndex = '2';
          if (containerRef.current) {
            containerRef.current.appendChild(div);
            await tlb.render(viewport);
            // Override dimensions after render (setLayerDimensions overwrites with calc values)
            div.style.width = `${cssW}px`;
            div.style.height = `${cssH}px`;
          }
        } catch (e) {
          console.warn(`Page ${pageNum} text layer:`, e);
        }

        if (!cancelled) {
          lastKey.current = key;
          setStatus('done');
          onRendered?.();
        }
      } catch (e: any) {
        if (e?.name !== 'RenderingCancelledException') {
          console.error(`Page ${pageNum}:`, e);
          if (!cancelled) setStatus('error');
        }
      }
    })();

    return () => { cancelled = true; };
  }, [pdf, pageNum, scale]);

  return (
    <div ref={containerRef} className="relative">
      {status === 'loading' && (
        <div className="flex items-center justify-center bg-zinc-800/50 rounded-xl"
          style={{ width: 600, height: 800 }}>
          <div className="text-center">
            <div className="w-7 h-7 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            <p className="text-xs text-zinc-500">加载第 {pageNum} 页...</p>
          </div>
        </div>
      )}
      {status === 'error' && (
        <div className="flex items-center justify-center bg-red-500/10 rounded-xl border border-red-500/20"
          style={{ width: 600, height: 120 }}>
          <p className="text-xs text-red-400">第 {pageNum} 页加载失败</p>
        </div>
      )}
      <canvas ref={canvasRef} className="block" style={{ display: status === 'done' ? 'block' : 'none', position: 'relative', zIndex: 0, userSelect: 'none' }} />
    </div>
  );
}

// ─── Main viewer ───────────────────────────────────
export default function PdfViewer() {
  const { currentFile, currentPage, setCurrentPage, setTotalPages, scale, continuousPage, setSelectedText, clearSelection } = useStore();
  const containerRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [menuText, setMenuText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [useFallback, setUseFallback] = useState(false);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const mouseUpPos = useRef<{ x: number; y: number } | null>(null);
  const [renderCount, setRenderCount] = useState(0); // track rendered pages in continuous mode

  // Load PDF
  useEffect(() => {
    if (!currentFile) return;
    let cancelled = false;
    setUseFallback(false);
    async function loadPdf() {
      setError(null); setLoading(true);
      pdfDocRef.current?.destroy(); setPdfDoc(null); setRenderCount(0);
      try {
        const file = currentFile;
        if (!file) return;
        const raw = file.data;
        if (!raw || raw.byteLength === 0) throw new Error('PDF 数据为空');
        const pdfData = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
        const pdf = await pdfjsLib.getDocument({ data: pdfData }).promise;
        if (cancelled) { pdf.destroy(); return; }
        pdfDocRef.current = pdf; setPdfDoc(pdf); setPageCount(pdf.numPages);
        setTotalPages(pdf.numPages); setCurrentPage(1);
      } catch (err: any) { if (!cancelled) setError(err?.message || String(err)); }
      finally { if (!cancelled) setLoading(false); }
    }
    loadPdf();
    return () => { cancelled = true; pdfDocRef.current?.destroy(); };
  }, [currentFile?.id]);

  // Single page render
  const singlePageRef = useRef<HTMLDivElement>(null);
  const singleCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (continuousPage || !pdfDocRef.current) return;
    let cancelled = false;
    (async () => {
      const pdf = pdfDocRef.current;
      const canvas = singleCanvasRef.current;
      const parent = singlePageRef.current;
      if (!pdf || !canvas || !parent) return;
      try {
        const page = await pdf.getPage(currentPage);
        const dpr = window.devicePixelRatio || 1;
        const viewport = page.getViewport({ scale });
        const cssW = viewport.width, cssH = viewport.height;
        canvas.width = cssW * dpr;
        canvas.height = cssH * dpr;
        canvas.style.width = `${cssW}px`;
        canvas.style.height = `${cssH}px`;
        const ctx = canvas.getContext('2d');
        if (!ctx || cancelled) return;
        ctx.scale(dpr, dpr);
        await page.render({ canvasContext: ctx, viewport }).promise;
        if (cancelled) return;
        parent.querySelector('.textLayer')?.remove();
        const tlb = new TextLayerBuilder({ pdfPage: page });
        const div = tlb.div;
        div.style.setProperty('--scale-factor', String(scale));
        div.style.position = 'absolute';
        div.style.left = '0';
        div.style.top = '0';
        div.style.zIndex = '2';
        parent.appendChild(div);
        await tlb.render(viewport);
        div.style.width = `${cssW}px`;
        div.style.height = `${cssH}px`;
      } catch (e: any) {
        if (e?.name !== 'RenderingCancelledException') console.error(e);
      }
    })();
    return () => { cancelled = true; };
  }, [currentFile?.id, currentPage, scale, continuousPage]);

  // Wheel handler
  const wheelTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleWheel = useCallback((e: React.WheelEvent) => {
    if (continuousPage || !pdfDocRef.current) return;
    if (wheelTimeout.current) return;
    wheelTimeout.current = setTimeout(() => { wheelTimeout.current = null; }, 300);
    if (e.deltaY > 0) setCurrentPage(Math.min(pageCount, currentPage + 1));
    else if (e.deltaY < 0) setCurrentPage(Math.max(1, currentPage - 1));
  }, [continuousPage, pageCount, currentPage, setCurrentPage]);

  // Selection
  const handleSelection = useCallback(() => {
    const mp = mouseUpPos.current;
    requestAnimationFrame(() => {
      const sel = window.getSelection();
      if (!sel) { setMenuPos(null); return; }
      const raw = sel.toString().trim();
      if (!raw || raw.length < 2 || /^[\s\W]+$/.test(raw)) { setMenuPos(null); return; }
      const range = sel.getRangeAt(0);
      if (!range) { setMenuPos(null); return; }
      const rects = getFilteredRects(range);
      if (rects.length === 0) { setMenuPos(null); return; }
      const anchor = getBestAnchor(rects, mp?.x, mp?.y, sel);
      const clean = cleanText(raw).slice(0, 3000);
      setMenuText(clean);
      setSelectedText(clean);
      setMenuPos({ x: anchor.x, y: anchor.y });
    });
  }, [setSelectedText, setMenuPos, setMenuText]);

  const handleMouseUpWithPos = useCallback((e: React.MouseEvent) => {
    mouseUpPos.current = { x: e.clientX, y: e.clientY };
    handleSelection();
  }, [handleSelection]);

  // OCR
  const handleOcr = useCallback(async () => {
    const canvas = singleCanvasRef.current;
    const sv = useStore.getState().settings;
    const fid = currentFile?.id;
    if (!canvas || !sv || !fid) return;
    setOcrLoading(true);
    try {
      const b64 = canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
      const { ocrImage } = await import('../services/ai');
      const text = await ocrImage(sv, b64);
      const { StorageService } = await import('../services/storage');
      await StorageService.saveMessage({ id: crypto.randomUUID(), fileId: fid, role: 'assistant',
        content: `OCR result (page ${currentPage})\n\n${text}`, timestamp: Date.now() });
      useStore.getState().loadMessages();
      useStore.getState().setActiveTab('chat');
    } catch (err: any) {
      console.error(err);
      const { StorageService } = await import('../services/storage');
      await StorageService.saveMessage({ id: crypto.randomUUID(), fileId: currentFile!.id!, role: 'assistant',
        content: `OCR failed: ${err.message}`, timestamp: Date.now() });
      useStore.getState().loadMessages();
    } finally { setOcrLoading(false); }
  }, [currentPage, currentFile]);

  const handlePrev = () => setCurrentPage(Math.max(1, currentPage - 1));
  const handleNext = () => setCurrentPage(Math.min(pageCount, currentPage + 1));

  if (!currentFile) return (
    <div className="flex-1 bg-zinc-900 flex items-center justify-center">
      <div className="text-center">
        <div className="w-20 h-20 rounded-2xl bg-zinc-800 flex items-center justify-center mx-auto mb-4">
          <span className="text-3xl opacity-30">📖</span>
        </div>
        <p className="text-sm font-medium text-zinc-400">选择一个 PDF 开始阅读</p>
        <p className="text-xs text-zinc-600 mt-1">或点击左侧添加文件上传</p>
      </div>
    </div>
  );

  if (useFallback) return (
    <div className="flex-1 bg-zinc-900 flex items-center justify-center">
      <div className="text-center max-w-md">
        <div className="w-16 h-16 rounded-2xl bg-zinc-800 flex items-center justify-center mx-auto mb-4">
          <span className="text-2xl opacity-30">📄</span>
        </div>
        <p className="text-sm font-medium text-zinc-300 mb-3">PDF.js 无法渲染此文件</p>
        <button onClick={() => { const blob = new Blob([currentFile.data], { type: 'application/pdf' }); window.open(URL.createObjectURL(blob), '_blank'); }}
          className="bg-gradient-to-r from-indigo-500 to-indigo-600 text-white px-5 py-2 rounded-xl text-sm hover:from-indigo-600 hover:to-indigo-700 transition-all shadow-lg shadow-indigo-500/20 font-medium">在新标签页打开</button>
        <button onClick={() => { setUseFallback(false); setError(null); }}
          className="block mx-auto mt-3 text-xs text-zinc-500 hover:text-indigo-400 transition-colors">返回</button>
      </div>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <PdfToolbar onPrev={handlePrev} onNext={handleNext} onOcr={handleOcr} ocrLoading={ocrLoading} />
      <div className="flex-1 flex overflow-hidden">
        <ThumbnailPanel pageCount={pageCount} currentPage={currentPage} onPageClick={setCurrentPage} />
        <div ref={containerRef} className="flex-1 overflow-auto bg-zinc-900" onMouseUp={handleMouseUpWithPos} onWheel={handleWheel}>
          {loading && (
            <div className="p-12 text-center">
              <div className="w-12 h-12 rounded-xl bg-zinc-800 flex items-center justify-center mx-auto mb-3 animate-pulse">
                <span className="text-xl opacity-30">📄</span>
              </div>
              <p className="text-sm text-zinc-500">加载 PDF 中...</p>
            </div>
          )}
          {error && (
            <div className="flex items-center justify-center p-8">
              <div className="bg-red-500/10 border border-red-500/20 rounded-2xl p-6 max-w-md">
                <p className="text-sm text-red-400 font-medium mb-3">❌ {error}</p>
                <button onClick={() => setUseFallback(true)} className="mr-2 border border-zinc-600 text-zinc-300 px-3 py-1.5 rounded-xl text-xs hover:bg-zinc-800 transition-colors">原生查看器</button>
                <button onClick={() => { setError(null); setPdfDoc(null); useStore.getState().selectFile(currentFile.id); }}
                  className="bg-gradient-to-r from-indigo-500 to-indigo-600 text-white px-3 py-1.5 rounded-xl text-xs hover:from-indigo-600 hover:to-indigo-700 transition-all font-medium">重试</button>
              </div>
            </div>
          )}
          {!loading && !error && continuousPage && pdfDoc && (
            <div className="py-6 px-4 space-y-4">
              <div className="text-center text-xs text-zinc-500 mb-2">
                {pageCount} 页 · 加载中...
              </div>
              {Array.from({ length: pageCount }, (_, i) => i + 1).map(p => (
                <div key={p} className="shadow-xl bg-white rounded-sm mx-auto" style={{ width: 'fit-content' }}>
                  <PdfPage pdf={pdfDoc} pageNum={p} scale={scale}
                    onRendered={() => setRenderCount(c => c + 1)} />
                </div>
              ))}
            </div>
          )}
          {!loading && !error && !continuousPage && pdfDoc && (
            <div className="py-6 px-4 flex justify-center" style={{ minHeight: '100%' }}>
              <div className="flex flex-col items-center" style={{ maxHeight: 'calc(100vh - 120px)', overflowY: 'auto' }}>
                <div ref={singlePageRef} className="relative shadow-xl bg-white">
                  <canvas ref={singleCanvasRef} className="block" />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      {menuPos && menuText && (
        <FloatingMenu text={menuText} anchorX={menuPos.x} anchorY={menuPos.y}
          onClose={() => { setMenuPos(null); clearSelection(); }} />
      )}
    </div>
  );
}
