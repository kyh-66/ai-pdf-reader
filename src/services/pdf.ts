import * as pdfjsLib from 'pdfjs-dist';

let initialized = false;

export function initPdfWorker(): void {
  if (initialized) return;
  try {
    const workerUrl = chrome.runtime?.getURL('pdf.worker.min.mjs');
    if (workerUrl) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
      initialized = true;
    }
  } catch (e) {
    console.warn('PDF worker init failed, will try lazy init:', e);
  }
}

export async function initPdfDocument(data: ArrayBuffer) {
  if (!initialized) initPdfWorker();
  return pdfjsLib.getDocument({ data }).promise;
}

export async function extractText(data: ArrayBuffer): Promise<string> {
  const pdf = await initPdfDocument(data);
  const pages: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items.map((item: any) => item.str).join(' ');
    pages.push(`[第 ${i} 页]\n${pageText}`);
  }
  return pages.join('\n\n');
}

export async function getPageCount(data: ArrayBuffer): Promise<number> {
  const pdf = await initPdfDocument(data);
  return pdf.numPages;
}

export async function getPageText(
  data: ArrayBuffer,
  pageNumber: number,
): Promise<string> {
  const pdf = await initPdfDocument(data);
  const page = await pdf.getPage(pageNumber);
  const content = await page.getTextContent();
  return content.items.map((item: any) => item.str).join(' ');
}
