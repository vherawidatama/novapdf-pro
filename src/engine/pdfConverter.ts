import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import {
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import { createWorker, type Worker as TesseractWorker } from 'tesseract.js';
import type { CompressOptions } from '../types/pdf';
import { loadPdfProxy } from './pdfRenderer';
import { parsePageRange } from '../utils/id';

export type DocxConversionMode = 'smart-ocr' | 'visual' | 'hybrid' | 'text-only';
export type OcrLang = 'eng+ind' | 'ind' | 'eng';

export interface DocxExportOptions {
  pageRange?: string;
  mode?: DocxConversionMode;
  ocrLanguage?: OcrLang;
  password?: string;
  onProgress?: (current: number, total: number, status?: string) => void;
}

interface LineItem {
  text: string;
  x: number;
  y: number;
  fontSize: number;
}

async function extractStructuredLinesFromPage(
  page: Awaited<ReturnType<Awaited<ReturnType<typeof loadPdfProxy>>['getPage']>>
): Promise<LineItem[][]> {
  const viewport = page.getViewport({ scale: 1 });
  const textContent = await page.getTextContent();

  const items: LineItem[] = [];
  for (const raw of textContent.items) {
    if (!('str' in raw) || !raw.str.trim()) continue;
    const x = raw.transform[4];
    const y = viewport.height - raw.transform[5];
    const fontSize = Math.abs(raw.transform[0]) || Math.abs(raw.height) || 11;
    items.push({ text: raw.str, x, y, fontSize });
  }

  items.sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: LineItem[][] = [];
  for (const item of items) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(lastRow[0].y - item.y) <= Math.max(4, item.fontSize * 0.45)) {
      lastRow.push(item);
    } else {
      rows.push([item]);
    }
  }
  rows.forEach((r) => r.sort((a, b) => a.x - b.x));
  return rows;
}

async function renderPageToPngData(
  page: Awaited<ReturnType<Awaited<ReturnType<typeof loadPdfProxy>>['getPage']>>,
  scale: number
): Promise<{
  canvas: HTMLCanvasElement;
  pngBytes: Uint8Array;
  baseWidth: number;
  baseHeight: number;
}> {
  const baseVp = page.getViewport({ scale: 1 });
  const renderVp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(renderVp.width));
  canvas.height = Math.max(1, Math.floor(renderVp.height));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: renderVp }).promise;
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
  const pngBytes = blob ? new Uint8Array(await blob.arrayBuffer()) : new Uint8Array();
  return { canvas, pngBytes, baseWidth: baseVp.width, baseHeight: baseVp.height };
}

function splitRowIntoCells(row: LineItem[]): string[] {
  const cells: string[] = [];
  let currentCell = '';
  let prevX = -1;
  for (const item of row) {
    if (prevX >= 0 && item.x - prevX > 28) {
      cells.push(currentCell.trim());
      currentCell = item.text;
    } else {
      currentCell = currentCell ? `${currentCell} ${item.text}` : item.text;
    }
    prevX = item.x + item.text.length * item.fontSize * 0.45;
  }
  if (currentCell.trim()) cells.push(currentCell.trim());
  return cells;
}

function buildDocxElementsFromRows(rows: LineItem[][]): (Paragraph | Table)[] {
  const elements: (Paragraph | Table)[] = [];
  let tableBuffer: string[][] = [];

  const flushTable = () => {
    if (tableBuffer.length === 0) return;
    if (tableBuffer.length >= 2) {
      const colCount = Math.max(...tableBuffer.map((r) => r.length));
      const docxRows = tableBuffer.map((cells, rIdx) => {
        const padded = Array.from({ length: colCount }, (_, c) => cells[c] || '');
        return new TableRow({
          children: padded.map(
            (cellText) =>
              new TableCell({
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: cellText,
                        bold: rIdx === 0,
                        size: 20,
                      }),
                    ],
                  }),
                ],
              })
          ),
        });
      });
      elements.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: docxRows,
        })
      );
      elements.push(new Paragraph({ text: '', spacing: { after: 120 } }));
    } else {
      elements.push(
        new Paragraph({
          children: [new TextRun({ text: tableBuffer[0].join('   '), size: 22 })],
          spacing: { after: 100 },
        })
      );
    }
    tableBuffer = [];
  };

  for (const row of rows) {
    const cells = splitRowIntoCells(row);
    if (cells.length >= 3) {
      tableBuffer.push(cells);
      continue;
    }
    flushTable();

    const lineText = row
      .map((i) => i.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!lineText) continue;

    const maxFont = Math.max(...row.map((i) => i.fontSize));
    if (maxFont >= 18) {
      elements.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          children: [new TextRun({ text: lineText, bold: true, size: Math.round(maxFont * 2) })],
          spacing: { before: 160, after: 100 },
        })
      );
    } else if (maxFont >= 14) {
      elements.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          children: [new TextRun({ text: lineText, bold: true, size: Math.round(maxFont * 2) })],
          spacing: { before: 120, after: 80 },
        })
      );
    } else {
      elements.push(
        new Paragraph({
          children: [new TextRun({ text: lineText, size: Math.max(18, Math.round(maxFont * 2)) })],
          spacing: { after: 100 },
        })
      );
    }
  }

  flushTable();
  return elements;
}

function buildImageParagraph(
  pngBytes: Uint8Array,
  baseWidth: number,
  baseHeight: number
): Paragraph {
  // Fit nicely inside standard A4 Word body width (~600px at 96 DPI)
  const maxW = 600;
  const maxH = 840;
  const scale = Math.min(maxW / Math.max(baseWidth, 1), maxH / Math.max(baseHeight, 1));
  const width = Math.max(120, Math.round(baseWidth * scale));
  const height = Math.max(120, Math.round(baseHeight * scale));
  return new Paragraph({
    children: [
      new ImageRun({
        type: 'png',
        data: pngBytes,
        transformation: { width, height },
      }),
    ],
    spacing: { after: 120 },
  });
}

async function extractStructuredLines(
  bytes: Uint8Array,
  pageRange = 'all',
  password?: string
): Promise<{ pageNumber: number; lines: LineItem[][] }[]> {
  const proxy = await loadPdfProxy(bytes, password);
  const indices = parsePageRange(pageRange, proxy.numPages);
  const result: { pageNumber: number; lines: LineItem[][] }[] = [];

  for (const idx of indices) {
    const page = await proxy.getPage(idx + 1);
    const rows = await extractStructuredLinesFromPage(page);
    result.push({ pageNumber: idx + 1, lines: rows });
  }

  await proxy.destroy();
  return result;
}

export async function convertPdfToDocx(
  bytes: Uint8Array,
  optionsOrRange: string | DocxExportOptions = 'all',
  legacyPassword?: string
): Promise<Uint8Array> {
  const opts: DocxExportOptions =
    typeof optionsOrRange === 'string'
      ? { pageRange: optionsOrRange, password: legacyPassword, mode: 'smart-ocr' }
      : optionsOrRange;

  const mode: DocxConversionMode = opts.mode || 'smart-ocr';
  const ocrLanguage: OcrLang = opts.ocrLanguage || 'eng+ind';
  const proxy = await loadPdfProxy(bytes, opts.password);
  const indices = parsePageRange(opts.pageRange || 'all', proxy.numPages);

  const children: (Paragraph | Table)[] = [];
  let ocrWorker: TesseractWorker | null = null;
  let activePageSeq = 0;

  const ensureOcrWorker = async (): Promise<TesseractWorker> => {
    if (ocrWorker) return ocrWorker;
    opts.onProgress?.(activePageSeq + 1, indices.length, `Loading OCR engine (${ocrLanguage})...`);
    ocrWorker = await createWorker(ocrLanguage, 1, {
      logger: (m) => {
        if (m.status) {
          const pct = typeof m.progress === 'number' ? ` (${Math.round(m.progress * 100)}%)` : '';
          opts.onProgress?.(activePageSeq + 1, indices.length, `OCR Page ${activePageSeq + 1}: ${m.status}${pct}`);
        }
      },
    });
    return ocrWorker;
  };

  try {
    for (let i = 0; i < indices.length; i++) {
      activePageSeq = i;
      const idx = indices[i];
      if (i > 0) {
        children.push(new Paragraph({ children: [new PageBreak()] }));
      }

      const page = await proxy.getPage(idx + 1);
      opts.onProgress?.(i + 1, indices.length, `Processing page ${idx + 1} of ${proxy.numPages}...`);

      if (mode === 'visual') {
        const rendered = await renderPageToPngData(page, 2.2);
        if (rendered.pngBytes.byteLength > 0) {
          children.push(buildImageParagraph(rendered.pngBytes, rendered.baseWidth, rendered.baseHeight));
        }
        continue;
      }

      const rows = await extractStructuredLinesFromPage(page);
      const totalChars = rows.reduce(
        (acc, r) => acc + r.reduce((s, item) => s + item.text.trim().length, 0),
        0
      );

      if (mode === 'hybrid') {
        const rendered = await renderPageToPngData(page, 1.8);
        if (rendered.pngBytes.byteLength > 0) {
          children.push(buildImageParagraph(rendered.pngBytes, rendered.baseWidth, rendered.baseHeight));
        }
        if (totalChars >= 15) {
          children.push(...buildDocxElementsFromRows(rows));
        } else {
          try {
            const worker = await ensureOcrWorker();
            const { data } = await worker.recognize(rendered.canvas);
            const ocrLines = data.text
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter(Boolean);
            for (const line of ocrLines) {
              children.push(
                new Paragraph({
                  children: [new TextRun({ text: line, size: 22 })],
                  spacing: { after: 90 },
                })
              );
            }
          } catch {
            // Keep visual image even if OCR fails (e.g. offline without cached lang data)
          }
        }
        continue;
      }

      if (totalChars >= 15 || mode === 'text-only') {
        if (rows.length > 0) {
          children.push(...buildDocxElementsFromRows(rows));
        } else {
          // Even in text-only mode, embed the page image so user never gets an empty placeholder
          const rendered = await renderPageToPngData(page, 2.0);
          if (rendered.pngBytes.byteLength > 0) {
            children.push(buildImageParagraph(rendered.pngBytes, rendered.baseWidth, rendered.baseHeight));
          }
        }
        continue;
      }

      // smart-ocr mode on a scanned / image-based PDF page (< 15 digital text chars)
      opts.onProgress?.(
        i + 1,
        indices.length,
        `Page ${idx + 1} is an image/scan — running Auto-OCR (${ocrLanguage})...`
      );
      const rendered = await renderPageToPngData(page, 2.2);
      let ocrSucceeded = false;

      try {
        const worker = await ensureOcrWorker();
        const { data } = await worker.recognize(rendered.canvas);
        const ocrParagraphs = data.text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);

        if (ocrParagraphs.length > 0) {
          ocrSucceeded = true;
          for (const line of ocrParagraphs) {
            children.push(
              new Paragraph({
                children: [new TextRun({ text: line, size: 22 })],
                spacing: { after: 100 },
              })
            );
          }
        }
      } catch {
        ocrSucceeded = false;
      }

      // If page is purely graphic / photo or OCR unavailable offline, embed crisp page image instead of blank page
      if (!ocrSucceeded && rendered.pngBytes.byteLength > 0) {
        children.push(buildImageParagraph(rendered.pngBytes, rendered.baseWidth, rendered.baseHeight));
      }
    }
  } finally {
    if (ocrWorker) {
      await (ocrWorker as TesseractWorker).terminate().catch(() => {});
    }
    await proxy.destroy();
  }

  opts.onProgress?.(indices.length, indices.length, 'Building Word (.docx) file...');
  const doc = new Document({
    creator: 'NovaPDF Pro',
    description: 'Converted from PDF by NovaPDF Pro',
    sections: [{ children: children.length > 0 ? children : [new Paragraph('')] }],
  });
  const arrayBuffer = await Packer.toArrayBuffer(doc);
  return new Uint8Array(arrayBuffer);
}

export async function convertPdfToXlsx(
  bytes: Uint8Array,
  pageRange = 'all',
  password?: string
): Promise<Uint8Array> {
  const pages = await extractStructuredLines(bytes, pageRange, password);
  const wb = XLSX.utils.book_new();

  for (const pageData of pages) {
    const aoa: string[][] = [];
    for (const row of pageData.lines) {
      const cells = splitRowIntoCells(row);
      if (cells.length > 0) {
        aoa.push(cells);
      }
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa.length > 0 ? aoa : [['(No selectable text detected on page — run OCR first for scanned tables)']]);
    XLSX.utils.book_append_sheet(wb, ws, `Page_${pageData.pageNumber}`);
  }

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}

export async function convertPdfToText(
  bytes: Uint8Array,
  pageRange = 'all',
  password?: string
): Promise<string> {
  const pages = await extractStructuredLines(bytes, pageRange, password);
  return pages
    .map((p) => {
      const body = p.lines.map((row) => row.map((i) => i.text).join(' ')).join('\n');
      return `=== Page ${p.pageNumber} ===\n${body}`;
    })
    .join('\n\n');
}

export async function convertPdfToImages(
  bytes: Uint8Array,
  options: {
    format: 'png' | 'jpeg';
    dpi: number;
    pageRange: string;
    baseName: string;
    password?: string;
    onProgress?: (current: number, total: number) => void;
  }
): Promise<{ name: string; bytes: Uint8Array; mimeType: string }[]> {
  const proxy = await loadPdfProxy(bytes, options.password);
  const indices = parsePageRange(options.pageRange, proxy.numPages);
  const scale = Math.max(0.75, (options.dpi || 150) / 72);
  const mime = options.format === 'png' ? 'image/png' : 'image/jpeg';
  const ext = options.format === 'png' ? 'png' : 'jpg';
  const results: { name: string; bytes: Uint8Array; mimeType: string }[] = [];

  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i];
    options.onProgress?.(i + 1, indices.length);
    const page = await proxy.getPage(idx + 1);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), mime, options.format === 'jpeg' ? 0.92 : undefined)
    );
    if (blob) {
      results.push({
        name: `${options.baseName}_page_${String(idx + 1).padStart(3, '0')}.${ext}`,
        bytes: new Uint8Array(await blob.arrayBuffer()),
        mimeType: mime,
      });
    }
  }

  await proxy.destroy();
  return results;
}

export async function convertImagesToPdf(
  files: { name: string; bytes: Uint8Array }[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setCreator('NovaPDF Pro');

  for (const file of files) {
    const lower = file.name.toLowerCase();
    let imgBytes = file.bytes;
    let isPng = lower.endsWith('.png');

    if (!isPng && !lower.endsWith('.jpg') && !lower.endsWith('.jpeg')) {
      const blob = new Blob([file.bytes.buffer as ArrayBuffer]);
      const url = URL.createObjectURL(blob);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 800;
      canvas.height = img.naturalHeight || 600;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const pngBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (!pngBlob) continue;
      imgBytes = new Uint8Array(await pngBlob.arrayBuffer());
      isPng = true;
    }

    const embedded = isPng ? await doc.embedPng(imgBytes) : await doc.embedJpg(imgBytes);
    const maxW = 595.28;
    const maxH = 841.89;
    const ratio = Math.min(maxW / embedded.width, maxH / embedded.height, 1);
    const drawW = embedded.width * ratio;
    const drawH = embedded.height * ratio;
    const page = doc.addPage([Math.max(drawW + 36, maxW), Math.max(drawH + 36, maxH)]);
    const { width, height } = page.getSize();
    page.drawImage(embedded, {
      x: (width - drawW) / 2,
      y: (height - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  return doc.save({ useObjectStreams: true });
}

async function htmlDocumentToPdf(htmlBody: string, landscape = false): Promise<Uint8Array> {
  const fullHtml = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 11pt; line-height: 1.5; color: #1e293b; margin: 24px; }
  h1, h2, h3 { color: #0f172a; margin-top: 16px; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 9.5pt; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; font-weight: 600; }
  img { max-width: 100%; height: auto; }
  pre { background: #f8fafc; padding: 10px; border-radius: 6px; white-space: pre-wrap; }
</style>
</head>
<body>${htmlBody}</body>
</html>`;

  if (window.electronAPI?.htmlToPdf) {
    const out = await window.electronAPI.htmlToPdf(fullHtml, { landscape });
    return out instanceof Uint8Array ? out : new Uint8Array(out);
  }

  const temp = document.createElement('div');
  temp.innerHTML = htmlBody;
  const plainText = (temp.innerText || temp.textContent || '').trim();
  return convertPlainTextToPdf(plainText || 'Converted Document');
}

export async function convertPlainTextToPdf(text: string, title = 'Document'): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setCreator('NovaPDF Pro');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontSize = 10.5;
  const margin = 48;
  const pageW = 595.28;
  const pageH = 841.89;
  const maxWidth = pageW - margin * 2;
  const lineHeight = 15;

  let page = doc.addPage([pageW, pageH]);
  let y = pageH - margin;

  const rawLines = text.split(/\r?\n/);
  for (const rawLine of rawLines) {
    const words = rawLine.split(' ');
    let currentLine = '';
    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) > maxWidth && currentLine) {
        if (y < margin + lineHeight) {
          page = doc.addPage([pageW, pageH]);
          y = pageH - margin;
        }
        page.drawText(currentLine, { x: margin, y, size: fontSize, font, color: rgb(0.1, 0.12, 0.16) });
        y -= lineHeight;
        currentLine = word;
      } else {
        currentLine = candidate;
      }
    }
    if (y < margin + lineHeight) {
      page = doc.addPage([pageW, pageH]);
      y = pageH - margin;
    }
    if (currentLine) {
      page.drawText(currentLine, { x: margin, y, size: fontSize, font, color: rgb(0.1, 0.12, 0.16) });
    }
    y -= lineHeight;
  }

  return doc.save({ useObjectStreams: true });
}

export async function convertDocxToPdf(bytes: Uint8Array): Promise<Uint8Array> {
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const result = await mammoth.convertToHtml({ arrayBuffer });
  return htmlDocumentToPdf(result.value, false);
}

export async function convertXlsxToPdf(bytes: Uint8Array): Promise<Uint8Array> {
  const wb = XLSX.read(bytes, { type: 'array' });
  const sections: string[] = [];
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const htmlTable = XLSX.utils.sheet_to_html(ws);
    sections.push(`<h2>${sheetName}</h2>${htmlTable}`);
  }
  return htmlDocumentToPdf(sections.join('<hr />'), true);
}

export async function convertAnyToPdf(file: { name: string; bytes: Uint8Array }): Promise<Uint8Array> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return file.bytes;
  if (lower.endsWith('.docx')) return convertDocxToPdf(file.bytes);
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    return convertXlsxToPdf(file.bytes);
  }
  if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    const html = new TextDecoder().decode(file.bytes);
    return htmlDocumentToPdf(html, false);
  }
  if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    const txt = new TextDecoder().decode(file.bytes);
    return convertPlainTextToPdf(txt, file.name);
  }
  if (/\.(png|jpe?g|webp|bmp|gif)$/.test(lower)) {
    return convertImagesToPdf([file]);
  }
  throw new Error(`Unsupported file type for PDF conversion: ${file.name}`);
}

export async function compressPdf(
  bytes: Uint8Array,
  opts: CompressOptions,
  password?: string,
  onProgress?: (current: number, total: number) => void
): Promise<Uint8Array> {
  if (opts.level === 'lossless') {
    const doc = await PDFDocument.load(bytes, {
      password: password || undefined,
      ignoreEncryption: !password,
    });
    const out = await PDFDocument.create();
    const copied = await out.copyPages(doc, doc.getPageIndices());
    copied.forEach((p) => out.addPage(p));
    return out.save({ useObjectStreams: true });
  }

  const proxy = await loadPdfProxy(bytes, password);
  const outDoc = await PDFDocument.create();
  outDoc.setCreator('NovaPDF Pro Optimizer');
  const scale = Math.max(0.75, opts.dpi / 72);

  for (let p = 1; p <= proxy.numPages; p++) {
    onProgress?.(p, proxy.numPages);
    const page = await proxy.getPage(p);
    const baseVp = page.getViewport({ scale: 1 });
    const renderVp = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(renderVp.width);
    canvas.height = Math.floor(renderVp.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: renderVp }).promise;

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', opts.jpegQuality)
    );
    if (!blob) continue;

    const jpgBytes = new Uint8Array(await blob.arrayBuffer());
    const embedded = await outDoc.embedJpg(jpgBytes);
    const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
    outPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: baseVp.width,
      height: baseVp.height,
    });
  }

  await proxy.destroy();
  return outDoc.save({ useObjectStreams: true });
}
