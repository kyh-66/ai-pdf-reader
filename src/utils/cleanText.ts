// ─── Text cleaning helper ─────────────────────────
export function cleanText(text: string): string {
  if (!text) return '';
  return text
    .replace(/\r\n/g, '\n')                              // Windows → Unix
    .replace(/\u00AD/g, '')                              // remove soft hyphens
    .replace(/(\w)-\s*\n\s*(\w)/g, '$1$2')              // join hyphenated line breaks: "concentra-\ntions" → "concentrations"
    .replace(/(\w)\s*\n\s*([a-z])/g, '$1 $2')            // line break mid-sentence (lowercase continuation) → space
    .replace(/\n(?=[a-z])/g, ' ')                        // line break before lowercase → space
    .replace(/\n{3,}/g, '\n\n')                          // max 2 consecutive newlines
    .replace(/[ \t]{3,}/g, '  ')                         // max 2 spaces
    .replace(/^(?:\d+\s*)?$/gm, '')                      // remove lines that are only a number (page numbers)
    .replace(/^\s+$/gm, '')                               // remove whitespace-only lines
    .replace(/\n\s*\n\s*\n/g, '\n\n')                    // normalize multiple blank lines
    .trim();
}

/**
 * Extract visible text from selected PDF text items, sorted in reading order.
 * For multi-column layouts, items are grouped by column (left-to-right)
 * using an adaptive x-position threshold based on median item position.
 */
export function sortAndJoinTextItems(items: { str: string; x: number; y: number; width: number; height: number }[]): string {
  if (items.length === 0) return '';

  // 1. Group items into lines by y-position (within 1/3 of median line height)
  const sorted = [...items].sort((a, b) => a.y - b.y);
  const heights = sorted.map(i => i.height).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 10;
  const lineThreshold = medianH * 0.4;

  const lines: { y: number; items: typeof items }[] = [];
  for (const item of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(item.y - last.y) < lineThreshold) {
      last.items.push(item);
    } else {
      lines.push({ y: item.y, items: [item] });
    }
  }

  // 2. Within each line, sort left-to-right
  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
  }

  // 3. Detect columns (adaptive) — items grouped into left/right clusters
  const allX = items.map(i => i.x).sort((a, b) => a - b);
  const medianX = allX[Math.floor(allX.length / 2)] || 0;
  const colThreshold = (allX[allX.length - 1] - allX[0]) * 0.4;

  const hasTwoColumns = colThreshold > 50 && items.filter(i => i.x < medianX).length > 2
    && items.filter(i => i.x >= medianX).length > 2;

  if (hasTwoColumns) {
    // Process lines: for each line row, take left-column items first, then right-column
    const result: string[] = [];
    for (const line of lines) {
      const leftItems = line.items.filter(i => i.x < medianX);
      const rightItems = line.items.filter(i => i.x >= medianX);
      if (leftItems.length > 0) {
        result.push(leftItems.map(i => i.str).join(' '));
      }
      if (rightItems.length > 0) {
        result.push(rightItems.map(i => i.str).join(' '));
      }
    }
    return result.join('\n');
  }

  // 4. Single column: join all items per line
  return lines.map(line => line.items.map(i => i.str).join(' ')).join('\n');
}
