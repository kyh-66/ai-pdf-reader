import { useRef, useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Props {
  children: [React.ReactNode, React.ReactNode, React.ReactNode];
  defaultWidths?: [number, number];
  minWidths?: [number, number];
}

export default function ResizableLayout({ children, defaultWidths, minWidths }: Props) {
  const [left, right] = defaultWidths || [260, 380];
  const [minL, minR] = minWidths || [200, 280];
  const maxL = typeof window !== 'undefined' ? window.innerWidth - minR - 100 : 600;

  const [leftW, setLeftW] = useState(() => {
    try { return Number(localStorage.getItem('pdf-left-w')) || left; } catch { return left; }
  });
  const [rightW, setRightW] = useState(() => {
    try { return Number(localStorage.getItem('pdf-right-w')) || right; } catch { return right; }
  });
  const [leftOpen, setLeftOpen] = useState(() => {
    try { return localStorage.getItem('pdf-left-open') !== 'false'; } catch { return true; }
  });

  const dragging = useRef<'left' | 'right' | null>(null);
  const startX = useRef(0);
  const startW = useRef(0);

  useEffect(() => { try { localStorage.setItem('pdf-left-w', String(leftW)); } catch {} }, [leftW]);
  useEffect(() => { try { localStorage.setItem('pdf-right-w', String(rightW)); } catch {} }, [rightW]);
  useEffect(() => { try { localStorage.setItem('pdf-left-open', String(leftOpen)); } catch {} }, [leftOpen]);

  const onMouseDown = useCallback((side: 'left' | 'right') => (e: React.MouseEvent) => {
    e.preventDefault();
    dragging.current = side;
    startX.current = e.clientX;
    startW.current = side === 'left' ? leftW : rightW;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, [leftW, rightW]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragging.current) return;
      const dx = e.clientX - startX.current;
      if (dragging.current === 'left') {
        setLeftW(Math.max(minL, Math.min(maxL, startW.current + dx)));
      } else {
        setRightW(Math.max(minR, Math.min(window.innerWidth - leftW - 100, startW.current - dx)));
      }
    };
    const onUp = () => { dragging.current = null; document.body.style.cursor = ''; document.body.style.userSelect = ''; };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, [leftW, minL, maxL, minR]);

  return (
    <div className="h-full w-full flex overflow-hidden">
      {/* Left panel */}
      {leftOpen && (
        <>
          <div style={{ width: leftW, minWidth: minL }} className="flex-shrink-0 overflow-hidden">
            {children[0]}
          </div>
          <div onMouseDown={onMouseDown('left')}
            className="w-[3px] cursor-col-resize hover:bg-indigo-500/50 active:bg-indigo-500 transition-colors flex-shrink-0 bg-transparent relative group">
            <div className="absolute inset-y-0 -left-1 -right-1" />
          </div>
        </>
      )}

      {/* Left toggle */}
      <button onClick={() => setLeftOpen(!leftOpen)}
        className="flex-shrink-0 w-5 bg-zinc-950 hover:bg-zinc-800 border-r border-zinc-800 flex items-center justify-center text-zinc-600 hover:text-zinc-300 transition-all"
        title={leftOpen ? '收起左侧' : '展开左侧'}>
        {leftOpen ? <ChevronLeft size={12} /> : <ChevronRight size={12} />}
      </button>

      {/* Center */}
      <div className="flex-1 overflow-hidden">
        {children[1]}
      </div>

      {/* Right divider + panel */}
      <div onMouseDown={onMouseDown('right')}
        className="w-[3px] cursor-col-resize hover:bg-indigo-500/50 active:bg-indigo-500 transition-colors flex-shrink-0 bg-transparent relative group">
        <div className="absolute inset-y-0 -left-1 -right-1" />
      </div>
      <div style={{ width: rightW, minWidth: minR }} className="flex-shrink-0 overflow-hidden">
        {children[2]}
      </div>
    </div>
  );
}
