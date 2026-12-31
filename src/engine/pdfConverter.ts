import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import { Document, HeadingLevel, Packer, PageBreak, Paragraph, TextRun } from 'docx';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import type { CompressOptions } from '../types/pdf';
import { loadPdfProxy } from './pdfRenderer';
import { parsePageRange } from '../utils/id';

interface LineItem {
  text: string;
  x: number;
  y: number;
  fontSize: number;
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

    // Group items into horizontal rows by Y coordinate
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
    result.push({ pageNumber: idx + 1, lines: rows });
  }

  await proxy.destroy();
  return result;
}

export async function convertPdfToDocx(
  bytes: Uint8Array,
  pageRange = 'all',
  password?: string
): Promise<Uint8Array> {
  const pages = await extractStructuredLines(bytes, pageRange, password);
  const children: Paragraph[] = [];

  pages.forEach((pageData, pageIdx) => {
    if (pageIdx > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
    if (pageData.lines.length === 0) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: `[Page ${pageData.pageNumber} — Image / No selectable text]` })],
        })
      );
    } else {
      for (const row of pageData.lines) {
        const lineText = row.map((i) => i.text).join(' ').replace(/\s+/g, ' ').trim();
        if (!lineText) continue;
        const maxFont = Math.max(...row.map((i) => i.fontSize));
        if (maxFont >= 18) {
          children.push(
            new Paragraph({
              heading: HeadingLevel.HEADING_1,
              children: [new TextRun({ text: lineText, bold: true, size: Math.round(maxFont * 2) })],
            })
          );
        } else if (maxFont >= 14) {
          children.push(
            new Paragraph({
              heading: HeadingLevel.HEADING_2,
              children: [new TextRun({ text: lineText, bold: true, size: Math.round(maxFont * 2) })],
            })
          );
        } else {
          children.push(
            new Paragraph({
              children: [new TextRun({ text: lineText, size: Math.max(18, Math.round(maxFont * 2)) })],
              spacing: { after: 100 },
            })
          );
        }
      }
    }
  });

  const doc = new Document({
    creator: 'NovaPDF Pro',
    description: 'Converted from PDF by NovaPDF Pro',
    sections: [{ children }],
  });
  const blob = await Packer.toBlob(doc);
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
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
      // Split cells when horizontal gap is wide (columnar tables)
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
      if (currentCell.trim()) {
        cells.push(currentCell.trim());
      }
      if (cells.length > 0) {
        aoa.push(cells);
      }
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa.length > 0 ? aoa : [['(No text detected on page)']]);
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

    // Normalize WebP/BMP/GIF via canvas to PNG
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

  // Fallback for browser preview without Electron main process: render extracted text cleanly into PDF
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

  // Visual re-compression at optimized DPI & JPEG quality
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
