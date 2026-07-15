/**
 * Shared selection controller — rect validation, anchor computation, toolbar positioning.
 * Used by both the web page content script and the PDF reader app.
 */

const DEBUG_SELECTION = false; // toggle for debug logs
function debug(...args: any[]) { if (DEBUG_SELECTION) console.log('[Selection]', ...args); }

/* ─── Rect validation ─────────────────────────────── */

export function isValidRect(r: DOMRect): boolean {
  return (
    Number.isFinite(r.left) &&
    Number.isFinite(r.top) &&
    Number.isFinite(r.right) &&
    Number.isFinite(r.bottom) &&
    r.width >= 2 &&
    r.height >= 5 &&
    r.width <= window.innerWidth * 0.95 &&
    r.height <= 120 &&
    r.right > 0 &&
    r.bottom > 0 &&
    r.left < window.innerWidth &&
    r.top < window.innerHeight
  );
}

export function getFilteredRects(range: Range): DOMRect[] {
  const raw = Array.from(range.getClientRects());
  debug('Raw rects:', raw.length, raw);

  let valid = raw.filter(isValidRect);
  debug('After basic filter:', valid.length, valid);

  if (valid.length < 2) return valid;

  // Compute median width and height
  const widths = valid.map(r => r.width).sort((a, b) => a - b);
  const heights = valid.map(r => r.height).sort((a, b) => a - b);
  const mw = widths[Math.floor(widths.length / 2)];
  const mh = heights[Math.floor(heights.length / 2)];

  // Remove outliers: rects whose width/height deviates >3x from median
  // or whose center is >500px from all other rects
  const centers = valid.map(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }));

  valid = valid.filter((r, i) => {
    const c = centers[i];
    // Width/height sanity
    if (r.width > mw * 4 || r.height > mh * 4) {
      debug(`Filter outlier dims: w=${r.width} h=${r.height} median w=${mw} h=${mh}`);
      return false;
    }
    // Distance sanity: must be within 500px of at least one other rect
    const hasCloseNeighbor = centers.some((c2, j) => {
      if (i === j) return false;
      return Math.hypot(c.x - c2.x, c.y - c2.y) < 500;
    });
    if (!hasCloseNeighbor && valid.length > 1) {
      debug(`Filter isolated rect:`, r);
      return false;
    }
    return true;
  });

  debug('After outlier filter:', valid.length, valid);
  return valid;
}

/* ─── Anchor selection ────────────────────────────── */

/** Closest-point-on-rect distance (0 if inside rect) */
export function distanceToRect(x: number, y: number, r: DOMRect): number {
  const dx = Math.max(r.left - x, 0, x - r.right);
  const dy = Math.max(r.top - y, 0, y - r.bottom);
  return Math.hypot(dx, dy);
}

/** Determine selection direction from the Selection object */
export function getSelectionDirection(sel: Selection): 'forward' | 'backward' | 'unknown' {
  try {
    if (!sel.anchorNode || !sel.focusNode) return 'unknown';
    const pos = sel.anchorNode.compareDocumentPosition(sel.focusNode);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return sel.anchorOffset <= sel.focusOffset ? 'forward' : 'backward';
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return sel.anchorOffset >= sel.focusOffset ? 'forward' : 'backward';
    // Same node
    return sel.anchorOffset <= sel.focusOffset ? 'forward' : 'backward';
  } catch {
    return 'unknown';
  }
}

export interface AnchorResult {
  rect: DOMRect;
  x: number;   // center X of the chosen rect (viewport)
  y: number;   // bottom Y of the chosen rect (viewport)
}

/**
 * Pick the best anchor rect from a list of valid client rects.
 * @param rects  Pre-filtered client rects
 * @param pointerX  mouseup clientX, if available
 * @param pointerY  mouseup clientY, if available
 * @param sel       Selection object (for direction detection fallback)
 */
export function getBestAnchor(
  rects: DOMRect[],
  pointerX?: number,
  pointerY?: number,
  sel?: Selection | null,
): AnchorResult {
  let chosen: DOMRect;

  if (pointerX !== undefined && pointerY !== undefined) {
    // Nearest rect using closest-point-on-rect distance
    let bestDist = Infinity;
    let bestIdx = 0;
    rects.forEach((r, i) => {
      const d = distanceToRect(pointerX!, pointerY!, r);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    });
    chosen = rects[bestIdx];
    debug('Anchor by pointer pos, chose rect #' + bestIdx, chosen);
  } else {
    // No pointer → use direction heuristic
    const dir = sel ? getSelectionDirection(sel) : 'unknown';
    if (dir === 'backward') {
      chosen = rects[0];
      debug('Anchor by reverse direction, chose rect #0');
    } else {
      chosen = rects[rects.length - 1];
      debug('Anchor by forward direction, chose rect #' + (rects.length - 1));
    }
  }

  return {
    rect: chosen,
    x: chosen.left + chosen.width / 2,
    y: chosen.bottom,
  };
}

/* ─── Toolbar positioning ─────────────────────────── */

export interface ToolbarPosition {
  left: number;
  top: number;
  /** Whether the toolbar is displayed above the anchor (vs below) */
  above: boolean;
}

const TOOLBAR_PADDING = 8;
const GAP = 8;

/**
 * Compute toolbar position given anchor info and measured toolbar dimensions.
 * @param anchorX  anchor center X (viewport)
 * @param anchorY  anchor bottom Y (viewport)
 * @param tw       toolbar offsetWidth (measured after render)
 * @param th       toolbar offsetHeight (measured after render)
 */
export function computeToolbarPosition(
  anchorX: number,
  anchorY: number,
  tw: number,
  th: number,
): ToolbarPosition {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  // Try above first
  let top = anchorY - th - GAP;
  let above = true;

  if (top < TOOLBAR_PADDING) {
    // Not enough room above → place below
    top = anchorY + GAP;
    above = false;
  }

  // If below also overflows, force to bottom of viewport
  if (top + th + TOOLBAR_PADDING > vh) {
    top = vh - th - TOOLBAR_PADDING;
  }

  // Horizontal centering with clamp
  let left = anchorX - tw / 2;
  left = Math.max(TOOLBAR_PADDING, Math.min(left, vw - tw - TOOLBAR_PADDING));

  debug('Toolbar pos:', { left, top, above, tw, th, vw, vh });
  return { left, top, above };
}
