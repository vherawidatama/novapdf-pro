import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerRaw from 'pdfjs-dist/build/pdf.worker.min.mjs?raw';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type {
  DocumentMetadata,
  PdfFormFieldOverlay,
  PdfOutlineItem,
  PdfTextSpan,
  SearchMatch,
} from '../types/pdf';
import { detectPdfFontStyle } from './pdfStyleDetector';

// Initialize PDF.js worker from an in-memory Blob so it works 100% offline under
// Electron file:// (no file:// CORS block) and in sandboxed browser environments.
let workerInitialized = false;
function ensurePdfWorker(): void {
  if (workerInitialized) return;
  workerInitialized = true;
  try {
    const blob = new Blob([pdfWorkerRaw], { type: 'text/javascript' });
    const blobUrl = URL.createObjectURL(blob);
    pdfjsLib.GlobalWorkerOptions.workerPort = new Worker(blobUrl, { type: 'module' });
  } catch {
    // Fallback to fake worker if Web Workers are unavailable
    const blob = new Blob([pdfWorkerRaw], { type: 'text/javascript' });
    pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
  }
}
ensurePdfWorker();

export class PasswordRequiredError extends Error {
  incorrect: boolean;
  constructor(incorrect = false) {
    super(incorrect ? 'Incorrect PDF password' : 'Password required to open PDF');
    this.name = 'PasswordRequiredError';
    this.incorrect = incorrect;
  }
}

export async function loadPdfProxy(
  bytes: Uint8Array,
  password?: string
): Promise<PDFDocumentProxy> {
  // Always pass a copy because PDF.js transfers the underlying ArrayBuffer to the worker
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);

  const loadingTask = pdfjsLib.getDocument({
    data: copy,
    password: password || undefined,
    useSystemFonts: true,
  });

  try {
    return await loadingTask.promise;
  } catch (err: unknown) {
    const e = err as { name?: string; code?: number; message?: string };
    if (e?.name === 'PasswordException') {
      throw new PasswordRequiredError(e.code === 2);
    }
    throw err;
  }
}

export async function extractMetadataAndOutline(
  proxy: PDFDocumentProxy,
  fileSize: number,
  isEncrypted = false
): Promise<{ metadata: DocumentMetadata; outline: PdfOutlineItem[] }> {
  let info: Record<string, unknown> = {};
  try {
    const meta = await proxy.getMetadata();
    info = (meta?.info as Record<string, unknown>) || {};
  } catch {
    info = {};
  }

  const metadata: DocumentMetadata = {
    title: String(info.Title || ''),
    author: String(info.Author || ''),
    subject: String(info.Subject || ''),
    keywords: String(info.Keywords || ''),
    creator: String(info.Creator || ''),
    producer: String(info.Producer || ''),
    pageCount: proxy.numPages,
    fileSize,
    isEncrypted,
  };

  const outline: PdfOutlineItem[] = [];
  try {
    const rawOutline = await proxy.getOutline();
    if (rawOutline && rawOutline.length > 0) {
      const resolveOutline = async (
        items: Awaited<ReturnType<PDFDocumentProxy['getOutline']>>
      ): Promise<PdfOutlineItem[]> => {
        if (!items) return [];
        const result: PdfOutlineItem[] = [];
        for (const item of items) {
          let pageIndex: number | null = null;
          try {
            let dest = item.dest;
            if (typeof dest === 'string') {
              dest = await proxy.getDestination(dest);
            }
            if (Array.isArray(dest) && dest[0]) {
              const ref = dest[0];
              if (typeof ref === 'number') {
                pageIndex = ref;
              } else {
                pageIndex = await proxy.getPageIndex(ref);
              }
            }
          } catch {
            pageIndex = null;
          }
          result.push({
            title: item.title || 'Untitled Bookmark',
            pageIndex,
            children: item.items ? await resolveOutline(item.items) : [],
          });
        }
        return result;
      };
      outline.push(...(await resolveOutline(rawOutline)));
    }
  } catch {
    // Outline optional
  }

  return { metadata, outline };
}

export async function renderPageToCanvas(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  scale: number,
  dpr = Math.min(window.devicePixelRatio || 1, 2)
): Promise<{ width: number; height: number; cancel: () => void }> {
  const viewport = page.getViewport({ scale });
  const renderViewport = page.getViewport({ scale: scale * dpr });

  canvas.width = Math.floor(renderViewport.width);
  canvas.height = Math.floor(renderViewport.height);
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { width: viewport.width, height: viewport.height, cancel: () => {} };
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const renderTask = page.render({
    canvasContext: ctx,
    viewport: renderViewport,
  });

  await renderTask.promise;

  return {
    width: viewport.width,
    height: viewport.height,
    cancel: () => renderTask.cancel(),
  };
}

export async function renderThumbnailDataUrl(
  proxy: PDFDocumentProxy,
  pageNumber: number,
  targetWidth = 150
): Promise<string> {
  const page = await proxy.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = targetWidth / Math.max(baseViewport.width, 1);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas.toDataURL('image/jpeg', 0.8);
}

export async function extractPageTextSpans(
  page: PDFPageProxy,
  pageIndex: number
): Promise<PdfTextSpan[]> {
  const viewport = page.getViewport({ scale: 1 });
  const textContent = await page.getTextContent();
  const rawSpans: (PdfTextSpan & { pxX: number; pxY: number; pxW: number; pxH: number })[] = [];
  const styles = textContent.styles as Record<string, { fontFamily?: string }> | undefined;

  for (const item of textContent.items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
    const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(item.height) || 12;
    const x = tx[4];
    const y = tx[5] - fontHeight * 0.88;
    const width = Math.max(item.width * (viewport.scale || 1), fontHeight * 0.4);
    const height = fontHeight * 1.12;
    const detected = detectPdfFontStyle(
      page,
      item.fontName,
      styles?.[item.fontName],
      item.transform
    );

    rawSpans.push({
      str: item.str,
      x: Math.max(0, x / viewport.width),
      y: Math.max(0, y / viewport.height),
      width: Math.min(1, width / viewport.width),
      height: Math.min(1, height / viewport.height),
      fontSize: Math.round(fontHeight * 10) / 10,
      pageIndex,
      fontFamily: detected.pdfFamily,
      wordFamily: detected.wordFamily,
      fontBold: detected.bold,
      fontItalic: detected.italic,
      rawFontName: detected.rawName,
      pxX: x,
      pxY: y,
      pxW: width,
      pxH: height,
    });
  }

  // Group fragmented word-by-word spans on the same baseline into clean editable line segments
  // while keeping distinct columns (e.g. left vs right signature blocks / table cells) separate.
  rawSpans.sort((a, b) => a.pxY - b.pxY || a.pxX - b.pxX);
  const rows: typeof rawSpans[] = [];
  for (const sp of rawSpans) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(lastRow[0].pxY - sp.pxY) <= Math.max(3.5, sp.fontSize * 0.42)) {
      lastRow.push(sp);
    } else {
      rows.push([sp]);
    }
  }

  const merged: PdfTextSpan[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.pxX - b.pxX);
    let cur: (typeof rawSpans)[number] | null = null;

    const flush = () => {
      if (!cur) return;
      merged.push({
        str: cur.str.replace(/\s+/g, ' ').trim(),
        x: Math.max(0, cur.pxX / viewport.width),
        y: Math.max(0, cur.pxY / viewport.height),
        width: Math.min(1, cur.pxW / viewport.width),
        height: Math.min(1, cur.pxH / viewport.height),
        fontSize: cur.fontSize,
        pageIndex: cur.pageIndex,
        fontFamily: cur.fontFamily,
        wordFamily: cur.wordFamily,
        fontBold: cur.fontBold,
        fontItalic: cur.fontItalic,
        rawFontName: cur.rawFontName,
      });
    };

    for (const sp of row) {
      if (!cur) {
        cur = { ...sp };
        continue;
      }
      const gap = sp.pxX - (cur.pxX + cur.pxW);
      const sameStyle =
        cur.wordFamily === sp.wordFamily &&
        cur.fontBold === sp.fontBold &&
        cur.fontItalic === sp.fontItalic &&
        Math.abs(cur.fontSize - sp.fontSize) <= 1.2;
      // Merge justified word gaps (up to ~1.8x fontSize) while keeping columns/tables separate
      const maxWordGap = Math.max(16, cur.fontSize * 1.8);
      if (sameStyle && gap <= maxWordGap && gap >= -cur.fontSize * 0.5) {
        const endsWithPunct = /[.,;:!?)]$/.test(cur.str);
        const needsSpace =
          (gap > cur.fontSize * 0.08 || (endsWithPunct && gap > 0.5)) &&
          !cur.str.endsWith(' ') &&
          !sp.str.startsWith(' ');
        cur.str = needsSpace ? `${cur.str} ${sp.str}` : `${cur.str}${sp.str}`;
        const rightEdge = Math.max(cur.pxX + cur.pxW, sp.pxX + sp.pxW);
        cur.pxW = rightEdge - cur.pxX;
        cur.pxY = Math.min(cur.pxY, sp.pxY);
        cur.pxH = Math.max(cur.pxH, sp.pxH);
      } else {
        flush();
        cur = { ...sp };
      }
    }
    flush();
  }

  return merged;
}

export async function extractPageFormFields(
  page: PDFPageProxy,
  pageIndex: number
): Promise<PdfFormFieldOverlay[]> {
  const viewport = page.getViewport({ scale: 1 });
  const annots = await page.getAnnotations();
  const fields: PdfFormFieldOverlay[] = [];

  for (const a of annots) {
    if (a.subtype !== 'Widget' || !a.rect) continue;
    const rect = viewport.convertToViewportRectangle(a.rect);
    const minX = Math.min(rect[0], rect[2]);
    const maxX = Math.max(rect[0], rect[2]);
    const minY = Math.min(rect[1], rect[3]);
    const maxY = Math.max(rect[1], rect[3]);

    const width = (maxX - minX) / viewport.width;
    const height = (maxY - minY) / viewport.height;
    if (width <= 0 || height <= 0) continue;

    let type: PdfFormFieldOverlay['type'] = 'text';
    if (a.fieldType === 'Btn') {
      type = a.radioButton ? 'radio' : 'checkbox';
    } else if (a.fieldType === 'Ch') {
      type = 'dropdown';
    }

    const options: string[] | undefined = Array.isArray(a.options)
      ? a.options.map((opt: { displayValue?: string; exportValue?: string } | string) =>
          typeof opt === 'string' ? opt : opt.displayValue || opt.exportValue || ''
        )
      : undefined;

    fields.push({
      id: a.id || `field_${pageIndex}_${fields.length}`,
      name: a.fieldName || `field_${pageIndex}_${fields.length}`,
      pageIndex,
      type,
      x: minX / viewport.width,
      y: minY / viewport.height,
      width,
      height,
      value: typeof a.fieldValue === 'string' ? a.fieldValue : '',
      checked: a.fieldValue === 'Yes' || a.fieldValue === 'On' || a.fieldValue === true,
      options,
      readOnly: Boolean(a.readOnly),
    });
  }

  return fields;
}

export async function searchDocumentText(
  proxy: PDFDocumentProxy,
  query: string
): Promise<SearchMatch[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const matches: SearchMatch[] = [];

  for (let p = 1; p <= proxy.numPages; p++) {
    const page = await proxy.getPage(p);
    const spans = await extractPageTextSpans(page, p - 1);
    spans.forEach((span, idx) => {
      if (span.str.toLowerCase().includes(q)) {
        matches.push({
          pageIndex: p - 1,
          spanIndex: idx,
          text: span.str,
          x: span.x,
          y: span.y,
          width: span.width,
          height: span.height,
        });
      }
    });
  }

  return matches;
}
