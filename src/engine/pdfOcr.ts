import { createWorker } from 'tesseract.js';
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import { loadPdfProxy } from './pdfRenderer';
import { parsePageRange } from '../utils/id';

export interface OcrProgress {
  page: number;
  totalPages: number;
  status: string;
  progress: number; // 0..1
}

export interface OcrPageResult {
  pageNumber: number;
  text: string;
  confidence: number;
}

export async function runPdfOcr(
  bytes: Uint8Array,
  options: {
    language: 'eng' | 'ind' | 'eng+ind';
    pageRange: string;
    makeSearchablePdf: boolean;
    password?: string;
    onProgress?: (p: OcrProgress) => void;
  }
): Promise<{
  pages: OcrPageResult[];
  fullText: string;
  searchablePdfBytes?: Uint8Array;
}> {
  const proxy = await loadPdfProxy(bytes, options.password);
  const indices = parsePageRange(options.pageRange, proxy.numPages);

  let currentPageIdx = 0;
  const worker = await createWorker(options.language, 1, {
    logger: (m) => {
      if (m.status) {
        options.onProgress?.({
          page: currentPageIdx + 1,
          totalPages: indices.length,
          status: m.status,
          progress: typeof m.progress === 'number' ? m.progress : 0,
        });
      }
    },
  });

  const results: OcrPageResult[] = [];
  let searchableDoc: PDFDocument | null = null;
  let invisibleFont = null;

  if (options.makeSearchablePdf) {
    searchableDoc = await PDFDocument.create();
    searchableDoc.setCreator('NovaPDF Pro OCR');
    invisibleFont = await searchableDoc.embedFont(StandardFonts.Helvetica);
  }

  try {
    for (let i = 0; i < indices.length; i++) {
      currentPageIdx = i;
      const pageIdx = indices[i];
      const page = await proxy.getPage(pageIdx + 1);
      const baseVp = page.getViewport({ scale: 1 });
      const ocrScale = 2.0;
      const renderVp = page.getViewport({ scale: ocrScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(renderVp.width);
      canvas.height = Math.floor(renderVp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: renderVp }).promise;

      const { data } = await worker.recognize(canvas);
      results.push({
        pageNumber: pageIdx + 1,
        text: data.text.trim(),
        confidence: Math.round(data.confidence || 0),
      });

      if (searchableDoc && invisibleFont) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
        );
        const outPage = searchableDoc.addPage([baseVp.width, baseVp.height]);
        if (blob) {
          const jpgBytes = new Uint8Array(await blob.arrayBuffer());
          const img = await searchableDoc.embedJpg(jpgBytes);
          outPage.drawImage(img, {
            x: 0,
            y: 0,
            width: baseVp.width,
            height: baseVp.height,
          });
        }

        // Embed invisible searchable OCR text layer matching recognized lines
        const lines = data.text.split(/\r?\n/).filter((l) => l.trim());
        const stepY = baseVp.height / Math.max(lines.length + 2, 12);
        lines.forEach((line, lineIdx) => {
          const safeLine = line.replace(/[^\x20-\x7E]/g, ' ');
          if (!safeLine.trim()) return;
          outPage.drawText(safeLine, {
            x: 24,
            y: Math.max(16, baseVp.height - (lineIdx + 1.5) * stepY),
            size: 9,
            font: invisibleFont,
            color: rgb(0, 0, 0),
            opacity: 0.01,
          });
        });
      }
    }
  } finally {
    await worker.terminate();
    await proxy.destroy();
  }

  const fullText = results
    .map((r) => `--- Page ${r.pageNumber} (Confidence: ${r.confidence}%) ---\n${r.text}`)
    .join('\n\n');

  const searchablePdfBytes = searchableDoc
    ? await searchableDoc.save({ useObjectStreams: true })
    : undefined;

  return { pages: results, fullText, searchablePdfBytes };
}
