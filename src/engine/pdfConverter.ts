import * as pdfjsLib from 'pdfjs-dist';
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import {
  Document,
  FrameAnchorType,
  FrameWrap,
  HorizontalPositionRelativeFrom,
  ImageRun,
  LineRuleType,
  Packer,
  PageBreak,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  TextWrappingType,
  VerticalPositionRelativeFrom,
  WidthType,
  type ISectionOptions,
} from 'docx';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import { createWorker, type Worker as TesseractWorker } from 'tesseract.js';
import type { CompressOptions } from '../types/pdf';
import { loadPdfProxy } from './pdfRenderer';
import { detectPdfFontStyle, sampleBoxColors } from './pdfStyleDetector';
import { parsePageRange } from '../utils/id';

export type DocxConversionMode = 'exact-editable' | 'flowing' | 'visual';
export type OcrLang = 'eng+ind' | 'ind' | 'eng';

export interface DocxExportOptions {
  pageRange?: string;
  mode?: DocxConversionMode;
  ocrLanguage?: OcrLang;
  password?: string;
  onProgress?: (current: number, total: number, status?: string) => void;
}

interface PositionedSpan {
  text: string;
  // Coordinates in PDF points (top-left origin)
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  wordFamily: string;
  bold: boolean;
  italic: boolean;
  textHex?: string;
  bgRgb?: [number, number, number];
}

type PdfPage = Awaited<ReturnType<Awaited<ReturnType<typeof loadPdfProxy>>['getPage']>>;

async function extractPositionedSpansFromPage(page: PdfPage): Promise<PositionedSpan[]> {
  const viewport = page.getViewport({ scale: 1 });
  const textContent = await page.getTextContent();
  const styles = textContent.styles as Record<string, { fontFamily?: string }> | undefined;

  const spans: PositionedSpan[] = [];
  for (const raw of textContent.items) {
    if (!('str' in raw) || !raw.str.trim()) continue;
    const tx = pdfjsLib.Util.transform(viewport.transform, raw.transform);
    const fontSize = Math.hypot(tx[2], tx[3]) || Math.abs(raw.height) || 11;
    const x = tx[4];
    const y = tx[5] - fontSize * 0.88;
    const width = Math.max(raw.width || fontSize * raw.str.length * 0.5, fontSize * 0.4);
    const height = fontSize * 1.15;
    const style = detectPdfFontStyle(page, raw.fontName, styles?.[raw.fontName], raw.transform);

    spans.push({
      text: raw.str,
      x: Math.max(0, x),
      y: Math.max(0, y),
      width,
      height,
      fontSize,
      wordFamily: style.wordFamily,
      bold: style.bold,
      italic: style.italic,
    });
  }
  return spans;
}

/**
 * Groups individual PDF text glyphs/spans into clean horizontal segments.
 * Preserves column gaps (e.g. tables) and style changes as separate segments so exact
 * X/Y alignment and mixed formatting are faithfully preserved.
 */
function groupSpansIntoSegments(spans: PositionedSpan[]): PositionedSpan[] {
  if (spans.length === 0) return [];
  const sorted = [...spans].sort((a, b) => a.y - b.y || a.x - b.x);

  // 1. Group into horizontal lines
  const rows: PositionedSpan[][] = [];
  for (const sp of sorted) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(lastRow[0].y - sp.y) <= Math.max(3.5, sp.fontSize * 0.42)) {
      lastRow.push(sp);
    } else {
      rows.push([sp]);
    }
  }

  // 2. Within each row, merge contiguous spans with matching style and small gap
  const segments: PositionedSpan[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let current: PositionedSpan | null = null;

    for (const sp of row) {
      if (!current) {
        current = { ...sp };
        continue;
      }
      const gap = sp.x - (current.x + current.width);
      const sameStyle =
        current.wordFamily === sp.wordFamily &&
        current.bold === sp.bold &&
        current.italic === sp.italic &&
        Math.abs(current.fontSize - sp.fontSize) <= 1.2;

      const maxMergeGap = Math.max(14, current.fontSize * 1.45);
      if (sameStyle && gap <= maxMergeGap && gap >= -current.fontSize * 0.6) {
        const needsSpace =
          gap > current.fontSize * 0.16 &&
          !current.text.endsWith(' ') &&
          !sp.text.startsWith(' ');
        current.text = needsSpace ? `${current.text} ${sp.text}` : `${current.text}${sp.text}`;
        const rightEdge = Math.max(current.x + current.width, sp.x + sp.width);
        current.width = rightEdge - current.x;
        current.height = Math.max(current.height, sp.height);
        current.y = Math.min(current.y, sp.y);
      } else {
        segments.push(current);
        current = { ...sp };
      }
    }
    if (current) segments.push(current);
  }

  return segments;
}

async function renderPageCanvas(
  page: PdfPage,
  scale: number
): Promise<{
  canvas: HTMLCanvasElement;
  baseWidth: number;
  baseHeight: number;
}> {
  const baseVp = page.getViewport({ scale: 1 });
  const renderVp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(renderVp.width));
  canvas.height = Math.max(1, Math.floor(renderVp.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: renderVp }).promise;
  }
  return { canvas, baseWidth: baseVp.width, baseHeight: baseVp.height };
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  return blob ? new Uint8Array(await blob.arrayBuffer()) : new Uint8Array();
}

function splitRowIntoCells(row: PositionedSpan[]): string[] {
  const cells: string[] = [];
  let currentCell = '';
  let prevRight = -1;
  for (const item of row) {
    if (prevRight >= 0 && item.x - prevRight > 24) {
      cells.push(currentCell.trim());
      currentCell = item.text;
    } else {
      currentCell = currentCell ? `${currentCell} ${item.text}` : item.text;
    }
    prevRight = item.x + item.width;
  }
  if (currentCell.trim()) cells.push(currentCell.trim());
  return cells;
}

function ensureDarkReadableHex(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  // In flowing mode (white Word paper), prevent invisible light/white text
  return lum > 205 ? '141922' : clean;
}

function buildFlowingElements(spans: PositionedSpan[]): (Paragraph | Table)[] {
  const sorted = [...spans].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: PositionedSpan[][] = [];
  for (const sp of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last[0].y - sp.y) <= Math.max(4, sp.fontSize * 0.45)) {
      last.push(sp);
    } else {
      rows.push([sp]);
    }
  }
  rows.forEach((r) => r.sort((a, b) => a.x - b.x));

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
                        font: 'Arial',
                        bold: rIdx === 0,
                        size: 20,
                        color: '1E293B',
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
          children: [
            new TextRun({
              text: tableBuffer[0].join('   '),
              font: 'Arial',
              size: 21,
              color: '1E293B',
            }),
          ],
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

    const lead = row[0];
    const maxFont = Math.max(...row.map((i) => i.fontSize));
    const color = lead.textHex ? ensureDarkReadableHex(lead.textHex) : '141922';

    elements.push(
      new Paragraph({
        children: [
          new TextRun({
            text: lineText,
            font: lead.wordFamily || 'Arial',
            size: Math.max(18, Math.round(maxFont * 2)),
            bold: lead.bold || maxFont >= 14,
            italics: lead.italic,
            color,
          }),
        ],
        spacing: {
          before: maxFont >= 14 ? 140 : 0,
          after: maxFont >= 14 ? 90 : 80,
        },
      })
    );
  }

  flushTable();
  return elements;
}

export async function convertPdfToDocx(
  bytes: Uint8Array,
  optionsOrRange: string | DocxExportOptions = 'all',
  legacyPassword?: string
): Promise<Uint8Array> {
  const opts: DocxExportOptions =
    typeof optionsOrRange === 'string'
      ? { pageRange: optionsOrRange, password: legacyPassword, mode: 'exact-editable' }
      : optionsOrRange;

  const mode: DocxConversionMode = opts.mode || 'exact-editable';
  const ocrLanguage: OcrLang = opts.ocrLanguage || 'eng+ind';
  const proxy = await loadPdfProxy(bytes, opts.password);
  const indices = parsePageRange(opts.pageRange || 'all', proxy.numPages);

  let ocrWorker: TesseractWorker | null = null;
  let activePageSeq = 0;

  const ensureOcrWorker = async (): Promise<TesseractWorker> => {
    if (ocrWorker) return ocrWorker;
    opts.onProgress?.(activePageSeq + 1, indices.length, `Loading OCR engine (${ocrLanguage})...`);
    ocrWorker = await createWorker(ocrLanguage, 1, {
      logger: (m) => {
        if (m.status) {
          const pct = typeof m.progress === 'number' ? ` (${Math.round(m.progress * 100)}%)` : '';
          opts.onProgress?.(
            activePageSeq + 1,
            indices.length,
            `OCR Page ${activePageSeq + 1}: ${m.status}${pct}`
          );
        }
      },
    });
    return ocrWorker;
  };

  const sections: ISectionOptions[] = [];
  const flowingChildren: (Paragraph | Table)[] = [];

  try {
    for (let i = 0; i < indices.length; i++) {
      activePageSeq = i;
      const idx = indices[i];
      const page = await proxy.getPage(idx + 1);
      opts.onProgress?.(i + 1, indices.length, `Processing page ${idx + 1} of ${proxy.numPages}...`);

      // Render high-res canvas (180 DPI = 2.5x PDF points)
      const renderScale = 2.5;
      const { canvas: canvasFull, baseWidth, baseHeight } = await renderPageCanvas(page, renderScale);
      const fullCtx = canvasFull.getContext('2d', { willReadFrequently: true });

      const pageSizeProps = {
        page: {
          size: {
            width: Math.round(baseWidth * 20),
            height: Math.round(baseHeight * 20),
            orientation:
              baseWidth > baseHeight ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
          },
          margin: { top: 0, right: 0, bottom: 0, left: 0, header: 0, footer: 0, gutter: 0 },
        },
      };

      // Mode 3: Pure Exact Visual Snapshot (Full-page PNG per section)
      if (mode === 'visual') {
        const pngBytes = await canvasToPngBytes(canvasFull);
        sections.push({
          properties: pageSizeProps,
          children: [
            new Paragraph({
              spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
              children: [
                new ImageRun({
                  type: 'png',
                  data: pngBytes,
                  transformation: {
                    width: Math.round((baseWidth * 96) / 72),
                    height: Math.round((baseHeight * 96) / 72),
                  },
                  floating: {
                    horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 0 },
                    verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 0 },
                    behindDocument: true,
                    allowOverlap: true,
                    wrap: { type: TextWrappingType.NONE },
                  },
                }),
              ],
            }),
          ],
        });
        continue;
      }

      // Extract digital text spans (after page.render so commonObjs font metadata is loaded!)
      const rawSpans = await extractPositionedSpansFromPage(page);
      const totalChars = rawSpans.reduce((sum, s) => sum + s.text.trim().length, 0);

      let segments: PositionedSpan[] = [];
      if (totalChars >= 15) {
        segments = groupSpansIntoSegments(rawSpans);
      } else {
        // Scanned / Image-only PDF page: run coordinate-aware Auto-OCR
        opts.onProgress?.(
          i + 1,
          indices.length,
          `Page ${idx + 1} is an image/scan — running coordinate Auto-OCR (${ocrLanguage})...`
        );
        try {
          const worker = await ensureOcrWorker();
          const { data } = await worker.recognize(canvasFull, {}, { blocks: true });
          const blocks = data.blocks || [];
          for (const block of blocks) {
            for (const para of block.paragraphs || []) {
              for (const line of para.lines || []) {
                const text = (line.text || '').replace(/\s+/g, ' ').trim();
                if (!text || !line.bbox) continue;
                const { x0, y0, x1, y1 } = line.bbox;
                const wPt = (x1 - x0) / renderScale;
                const hPt = (y1 - y0) / renderScale;
                if (wPt <= 2 || hPt <= 2) continue;
                segments.push({
                  text,
                  x: x0 / renderScale,
                  y: y0 / renderScale,
                  width: wPt,
                  height: hPt,
                  fontSize: Math.max(8, Math.min(48, hPt * 0.78)),
                  wordFamily: 'Arial',
                  bold: hPt >= 16,
                  italic: false,
                });
              }
            }
          }
        } catch {
          // Offline or OCR failed -> keep full background visual image cleanly
          segments = [];
        }
      }

      // Sample true rendered foreground & background colors for every segment
      if (fullCtx) {
        for (const seg of segments) {
          const sampled = sampleBoxColors(
            fullCtx,
            canvasFull.width,
            canvasFull.height,
            seg.x * renderScale,
            seg.y * renderScale,
            seg.width * renderScale,
            seg.height * renderScale
          );
          seg.textHex = sampled.textHex;
          seg.bgRgb = sampled.bgRgb;
        }
      }

      // Mode 2: Flowing Reflowable Document
      if (mode === 'flowing') {
        if (i > 0) {
          flowingChildren.push(new Paragraph({ children: [new PageBreak()] }));
        }
        if (segments.length > 0) {
          flowingChildren.push(...buildFlowingElements(segments));
        } else {
          const pngBytes = await canvasToPngBytes(canvasFull);
          const scaleToBody = Math.min(600 / Math.max(baseWidth, 1), 840 / Math.max(baseHeight, 1));
          flowingChildren.push(
            new Paragraph({
              children: [
                new ImageRun({
                  type: 'png',
                  data: pngBytes,
                  transformation: {
                    width: Math.round(baseWidth * scaleToBody),
                    height: Math.round(baseHeight * scaleToBody),
                  },
                }),
              ],
            })
          );
        }
        continue;
      }

      // Mode 1 (DEFAULT): Exact Layout + Editable Text (Nitro-Style)
      // Create text-free background layer by cleanly painting out each text box with its local sampled bgRgb
      const canvasBg = document.createElement('canvas');
      canvasBg.width = canvasFull.width;
      canvasBg.height = canvasFull.height;
      const bgCtx = canvasBg.getContext('2d');
      if (bgCtx) {
        bgCtx.drawImage(canvasFull, 0, 0);
        for (const seg of segments) {
          const [r, g, b] = seg.bgRgb || [255, 255, 255];
          const pxX = Math.max(0, seg.x * renderScale - 1.5);
          const pxY = Math.max(0, seg.y * renderScale - 1.5);
          const pxW = Math.min(canvasBg.width - pxX, seg.width * renderScale + 3.5);
          const pxH = Math.min(canvasBg.height - pxY, seg.height * renderScale + 3.0);
          bgCtx.fillStyle = `rgb(${r}, ${g}, ${b})`;
          bgCtx.fillRect(pxX, pxY, pxW, pxH);
        }
      }

      const bgPngBytes = await canvasToPngBytes(canvasBg);
      const sectionChildren: Paragraph[] = [
        // Anchor paragraph holding the exact edge-to-edge text-free visual background behind text
        new Paragraph({
          spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
          children: [
            new ImageRun({
              type: 'png',
              data: bgPngBytes,
              transformation: {
                width: Math.round((baseWidth * 96) / 72),
                height: Math.round((baseHeight * 96) / 72),
              },
              floating: {
                horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 0 },
                verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 0 },
                behindDocument: true,
                allowOverlap: true,
                wrap: { type: TextWrappingType.NONE },
              },
            }),
          ],
        }),
      ];

      // Add every editable text segment as a transparent Word frame at its exact (x, y) position
      const usedPositions = new Set<string>();
      for (const seg of segments) {
        const xTwips = Math.max(0, Math.round(seg.x * 20));
        let yTwips = Math.max(0, Math.round(Math.max(0, seg.y - seg.fontSize * 0.08) * 20));
        while (usedPositions.has(`${xTwips}_${yTwips}`)) {
          yTwips += 2;
        }
        usedPositions.add(`${xTwips}_${yTwips}`);

        const maxAvailableW = Math.max(240, Math.round((baseWidth - seg.x) * 20) - 40);
        const frameW = Math.min(
          maxAvailableW,
          Math.max(240, Math.round((seg.width + seg.fontSize * 1.45) * 20))
        );

        sectionChildren.push(
          new Paragraph({
            frame: {
              type: 'absolute',
              position: { x: xTwips, y: yTwips },
              width: frameW,
              anchor: {
                horizontal: FrameAnchorType.PAGE,
                vertical: FrameAnchorType.PAGE,
              },
              wrap: FrameWrap.NONE,
            },
            spacing: {
              before: 0,
              after: 0,
              line: Math.max(160, Math.round(seg.fontSize * 20 * 1.12)),
              lineRule: LineRuleType.EXACT,
            },
            children: [
              new TextRun({
                text: seg.text,
                font: seg.wordFamily || 'Arial',
                size: Math.max(12, Math.round(seg.fontSize * 2)),
                bold: seg.bold,
                italics: seg.italic,
                color: (seg.textHex || '#141922').replace('#', ''),
              }),
            ],
          })
        );
      }

      sections.push({
        properties: pageSizeProps,
        children: sectionChildren,
      });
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
    description: 'Converted from PDF with Exact Layout Preservation by NovaPDF Pro',
    sections:
      mode === 'flowing'
        ? [{ children: flowingChildren.length > 0 ? flowingChildren : [new Paragraph('')] }]
        : sections.length > 0
          ? sections
          : [{ children: [new Paragraph('')] }],
  });

  const arrayBuffer = await Packer.toArrayBuffer(doc);
  return new Uint8Array(arrayBuffer);
}

export async function convertPdfToXlsx(
  bytes: Uint8Array,
  pageRange = 'all',
  password?: string
): Promise<Uint8Array> {
  const proxy = await loadPdfProxy(bytes, password);
  const indices = parsePageRange(pageRange, proxy.numPages);
  const wb = XLSX.utils.book_new();

  try {
    for (const idx of indices) {
      const page = await proxy.getPage(idx + 1);
      const rawSpans = await extractPositionedSpansFromPage(page);
      const sorted = [...rawSpans].sort((a, b) => a.y - b.y || a.x - b.x);

      const rows: PositionedSpan[][] = [];
      for (const sp of sorted) {
        const last = rows[rows.length - 1];
        if (last && Math.abs(last[0].y - sp.y) <= Math.max(4, sp.fontSize * 0.45)) {
          last.push(sp);
        } else {
          rows.push([sp]);
        }
      }

      const aoa: string[][] = [];
      for (const row of rows) {
        row.sort((a, b) => a.x - b.x);
        const cells = splitRowIntoCells(row);
        if (cells.length > 0) aoa.push(cells);
      }

      const ws = XLSX.utils.aoa_to_sheet(
        aoa.length > 0
          ? aoa
          : [['(No selectable text detected on page — run OCR first for scanned tables)']]
      );
      XLSX.utils.book_append_sheet(wb, ws, `Page_${idx + 1}`);
    }
  } finally {
    await proxy.destroy();
  }

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}

export async function convertPdfToText(
  bytes: Uint8Array,
  pageRange = 'all',
  password?: string
): Promise<string> {
  const proxy = await loadPdfProxy(bytes, password);
  const indices = parsePageRange(pageRange, proxy.numPages);
  const chunks: string[] = [];

  try {
    for (const idx of indices) {
      const page = await proxy.getPage(idx + 1);
      const rawSpans = await extractPositionedSpansFromPage(page);
      const sorted = [...rawSpans].sort((a, b) => a.y - b.y || a.x - b.x);
      const rows: PositionedSpan[][] = [];
      for (const sp of sorted) {
        const last = rows[rows.length - 1];
        if (last && Math.abs(last[0].y - sp.y) <= Math.max(4, sp.fontSize * 0.45)) {
          last.push(sp);
        } else {
          rows.push([sp]);
        }
      }
      const body = rows
        .map((r) =>
          r
            .sort((a, b) => a.x - b.x)
            .map((i) => i.text)
            .join(' ')
        )
        .join('\n');
      chunks.push(`=== Page ${idx + 1} ===\n${body}`);
    }
  } finally {
    await proxy.destroy();
  }

  return chunks.join('\n\n');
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
