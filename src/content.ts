/**
 * Content script — singleton SelectionController for web page text selection.
 *
 * Architecture:
 *  - One IIFE, no globals.
 *  - Shadow DOM toolbar (isolated from page CSS).
 *  - Shared with PDF app via utils/selectionController.ts.
 *  - No DOM highlight nodes created by us — pure browser native selection.
 */

import {
  getFilteredRects,
  getBestAnchor,
  computeToolbarPosition,
} from './utils/selectionController';

(function () {
  const KEY = '__aiReaderSC';
  if ((document.documentElement as any)[KEY]) return;
  (document.documentElement as any)[KEY] = true;

  /* ── constants ────────────────────────────────── */
  const MENU_MIN_WIDTH = 260;
  const MENU_MAX_WIDTH = Math.min(340, window.innerWidth - 16);
  const MENU_HEIGHT = 40;

  const ACTION_LABELS: Record<string, string> = {
    translate: '翻译',
    summarize: '总结',
    explain: '解释',
    ask: '提问',
  };

  /* ── state ─────────────────────────────────────── */
  let host: HTMLDivElement | null = null;        // Shadow DOM host
  let root: ShadowRoot | null = null;
  let toolbar: HTMLDivElement | null = null;     // inner toolbar div
  let savedText = '';
  let savedRange: Range | null = null;
  let hideTimer: number | null = null;
  let pointerX: number | undefined;
  let pointerY: number | undefined;

  /* ── menu lifecycle ────────────────────────────── */

  function removeMenu() {
    if (host) { host.remove(); host = null; root = null; toolbar = null; }
  }

  function buildShadowDOM(): ShadowRoot | null {
    removeMenu();
    const h = document.createElement('div');
    h.style.cssText = 'position:fixed;z-index:2147483647;top:0;left:0;width:0;height:0;';
    const sr = h.attachShadow({ mode: 'closed' });
    // Inject isolated styles
    sr.innerHTML = `<style>
      :host { all: initial; }
      #tb {
        position:fixed;z-index:2147483647;
        display:flex;align-items:center;gap:2px;
        height:${MENU_HEIGHT}px;padding:2px 6px;
        background:rgba(255,255,255,.98);
        border:1px solid rgba(0,0,0,.1);
        border-radius:10px;
        box-shadow:0 6px 24px rgba(0,0,0,.16);
        white-space:nowrap;
        font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
        font-size:14px;
        user-select:none;
        -webkit-user-select:none;
        box-sizing:border-box;
        visibility:hidden; /* hidden until measured */
      }
      #tb .btn {
        display:inline-flex;align-items:center;gap:4px;
        height:32px;padding:0 10px;border:none;border-radius:6px;
        font-size:14px;font-weight:500;cursor:pointer;
        background:transparent;color:#333;
        transition:background .12s;
        white-space:nowrap;
        box-sizing:border-box;
      }
      #tb .btn:hover { background:#f0f0f0; }
      #tb .btn.loading { opacity:.5; cursor:wait; }
      #tb .sep { width:1px;height:20px;background:rgba(0,0,0,.08);margin:0 2px;flex-shrink:0; }
      #tb .close {
        display:inline-flex;align-items:center;justify-content:center;
        width:28px;height:28px;border:none;border-radius:6px;
        font-size:16px;cursor:pointer;background:transparent;color:#999;
        transition:background .12s;
      }
      #tb .close:hover { background:#f0f0f0; }
    </style><div id="tb"></div>`;
    document.body.appendChild(h);
    host = h;
    root = sr;
    toolbar = sr.getElementById('tb') as HTMLDivElement;
    return sr;
  }

  function renderToolbar(anchorX: number, anchorY: number) {
    const sr = buildShadowDOM();
    if (!sr || !toolbar) return;

    // Build buttons
    toolbar.innerHTML = '';
    const actions = ['translate', 'summarize', 'explain', 'ask'] as const;
    actions.forEach((key) => {
      const label = ACTION_LABELS[key] || key;
      const icons: Record<string, string> = { translate: '🌐', summarize: '📝', explain: '💡', ask: '🤖' };
      const btn = document.createElement('button');
      btn.className = 'btn';
      btn.dataset.action = key;
      btn.innerHTML = `${icons[key] || ''} ${label}`;
      btn.onclick = (e) => { e.stopPropagation(); doAction(key); };
      toolbar!.appendChild(btn);
    });

    // Separator + close
    const sep = document.createElement('div');
    sep.className = 'sep';
    toolbar.appendChild(sep);
    const close = document.createElement('button');
    close.className = 'close';
    close.textContent = '✕';
    close.onclick = (e) => { e.stopPropagation(); removeMenu(); };
    toolbar.appendChild(close);

    // Measure real size
    document.body.appendChild(host!); // ensure attached
    const tw = Math.max(MENU_MIN_WIDTH, Math.min(MENU_MAX_WIDTH, toolbar.offsetWidth));
    const th = toolbar.offsetHeight || MENU_HEIGHT;
    toolbar.style.width = tw + 'px';

    // Compute position
    const pos = computeToolbarPosition(anchorX, anchorY, tw, th);
    toolbar.style.left = pos.left + 'px';
    toolbar.style.top = pos.top + 'px';
    toolbar.style.visibility = 'visible';
  }

  /* ── action ────────────────────────────────────── */

  function doAction(action: string) {
    const text = savedText;
    removeMenu();
    if (!text) return;

    // Loading toast
    const toast = document.createElement('div');
    toast.style.cssText = [
      'position:fixed;z-index:2147483647;bottom:20px;right:20px;',
      'background:#4f46e5;color:#fff;padding:10px 18px;border-radius:10px;',
      'font-size:13px;font-family:-apple-system,sans-serif;',
      'box-shadow:0 4px 20px rgba(79,70,229,.3);',
    ].join('');
    toast.textContent = '⏳ 处理中...';
    document.body.appendChild(toast);

    chrome.runtime.sendMessage(
      { type: 'AI_ACTION', action, text },
      (resp) => {
        toast.remove();
        if (chrome.runtime.lastError) { showToast('❌ ' + chrome.runtime.lastError.message); return; }
        if (resp?.error) { showToast('❌ ' + resp.error); return; }
        showToast(resp?.result || '✅ 完成');
      },
    );
  }

  function showToast(msg: string) {
    const el = document.createElement('div');
    el.style.cssText = [
      'position:fixed;z-index:2147483647;bottom:20px;right:20px;max-width:420px;',
      'background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:10px 14px;',
      'font-size:13px;font-family:-apple-system,sans-serif;white-space:pre-wrap;',
      'box-shadow:0 4px 20px rgba(0,0,0,.1);line-height:1.5;',
    ].join('');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 8000);
  }

  /* ── selection handler ─────────────────────────── */

  function onSelectionEnd(e: MouseEvent) {
    if (host && !host.contains(e.target as Node)) {
      removeMenu();
    }
    if (hideTimer) { clearTimeout(hideTimer); }

    pointerX = e.clientX;
    pointerY = e.clientY;

    hideTimer = window.setTimeout(() => {
      hideTimer = null;
      const sel = window.getSelection();
      if (!sel) { removeMenu(); return; }
      const text = sel.toString().trim();
      if (!text || text.length < 2 || /^[\s\W]+$/.test(text)) { removeMenu(); return; }

      const range = sel.getRangeAt(0);
      if (!range) { removeMenu(); return; }

      // Filter rects
      const rects = getFilteredRects(range);
      if (rects.length === 0) { removeMenu(); return; }

      // Choose anchor
      const anchor = getBestAnchor(rects, pointerX, pointerY, sel);

      // Save text and range for action buttons
      savedText = text;
      savedRange = range.cloneRange();

      // Render
      renderToolbar(anchor.x, anchor.y);
    }, 100);
  }

  /* ── events ────────────────────────────────────── */

  document.addEventListener('pointerdown', (e: MouseEvent) => {
    if (host && !host.contains(e.target as Node)) {
      removeMenu();
    }
  }, true);

  document.addEventListener('pointerup', onSelectionEnd, true);

  // Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') removeMenu();
  }, true);

  // Scroll — close (cleanest behavior)
  document.addEventListener('scroll', removeMenu, { passive: true });

  // Resize — close
  window.addEventListener('resize', removeMenu, { passive: true });

  // Selection change — only close when selection becomes empty
  let selChangeTimer: number | null = null;
  document.addEventListener('selectionchange', () => {
    if (selChangeTimer) cancelAnimationFrame(selChangeTimer);
    selChangeTimer = requestAnimationFrame(() => {
      selChangeTimer = null;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.toString().trim()) {
        // Only close if we previously had a menu open (avoid unnecessary work)
        if (host) removeMenu();
      }
    });
  });
})();
