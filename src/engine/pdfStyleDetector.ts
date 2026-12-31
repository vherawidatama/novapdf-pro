import type { PDFPageProxy } from 'pdfjs-dist';

export interface DetectedFontStyle {
  pdfFamily: 'Helvetica' | 'TimesRoman' | 'Courier';
  wordFamily: string;
  loadedName?: string;
  bold: boolean;
  italic: boolean;
  rawName: string;
}

export interface SampledColors {
  textHex: string;
  bgHex: string;
  bgRgb: [number, number, number];
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Inspects PDF.js font descriptor (commonObjs) + textContent styles + transform matrix
 * to accurately detect original font family, loaded embedded font face, bold weight, and italic slant.
 */
export function detectPdfFontStyle(
  page: PDFPageProxy,
  fontKey: string,
  styleEntry?: { fontFamily?: string },
  transform?: number[]
): DetectedFontStyle {
  let rawName = '';
  let loadedName: string | undefined;
  try {
    if (page.commonObjs && page.commonObjs.has(fontKey)) {
      const obj = page.commonObjs.get(fontKey) as
        | { name?: string; fallbackName?: string; loadedName?: string }
        | undefined;
      rawName = obj?.name || obj?.fallbackName || '';
      loadedName = obj?.loadedName || fontKey;
    }
  } catch {
    // Font not yet loaded in commonObjs
  }

  // Strip subset prefix like "ABCDEE+Arial-BoldMT"
  const cleanName = rawName.replace(/^[A-Z]{6}\+/, '');
  const fallbackFamily = styleEntry?.fontFamily || '';
  const combined = `${cleanName} ${fallbackFamily}`.toLowerCase();

  const bold = /bold|black|heavy|semibold|demi|extrabold|medi(?:um)?/.test(combined);
  // Detect italic from font name OR italic shear in transform matrix (c = transform[2])
  const hasShear =
    Array.isArray(transform) &&
    transform.length >= 4 &&
    Math.abs(transform[2]) > Math.abs(transform[3]) * 0.08;
  const italic = /italic|oblique|slant|kursiv/.test(combined) || hasShear;

  let pdfFamily: 'Helvetica' | 'TimesRoman' | 'Courier' = 'Helvetica';
  let wordFamily = 'Arial';

  if (/courier|consolas|mono|menlo|monaco|fira\s*code|jetbrains/.test(combined)) {
    pdfFamily = 'Courier';
    wordFamily = /consolas/i.test(combined) ? 'Consolas' : 'Courier New';
  } else if (
    /times|georgia|cambria|garamond|palatino|bookman|book\s*antiqua|serif/.test(combined) &&
    !/sans/.test(combined)
  ) {
    pdfFamily = 'TimesRoman';
    if (/bookman/i.test(combined)) wordFamily = 'Bookman Old Style';
    else if (/book\s*antiqua|palatino/i.test(combined)) wordFamily = 'Book Antiqua';
    else if (/georgia/i.test(combined)) wordFamily = 'Georgia';
    else if (/cambria/i.test(combined)) wordFamily = 'Cambria';
    else if (/garamond/i.test(combined)) wordFamily = 'Garamond';
    else wordFamily = 'Times New Roman';
  } else {
    pdfFamily = 'Helvetica';
    if (/calibri/i.test(combined)) wordFamily = 'Calibri';
    else if (/segoe/i.test(combined)) wordFamily = 'Segoe UI';
    else if (/trebuchet/i.test(combined)) wordFamily = 'Trebuchet MS';
    else if (/century\s*gothic/i.test(combined)) wordFamily = 'Century Gothic';
    else if (/verdana/i.test(combined)) wordFamily = 'Verdana';
    else if (/tahoma/i.test(combined)) wordFamily = 'Tahoma';
    else if (/roboto/i.test(combined)) wordFamily = 'Roboto';
    else if (/inter/i.test(combined)) wordFamily = 'Inter';
    else wordFamily = 'Arial';
  }

  return {
    pdfFamily,
    wordFamily,
    bold,
    italic,
    rawName: cleanName || fallbackFamily || wordFamily,
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 255;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Samples local background color around a bounding box and foreground ink color inside it
 * directly from a rendered page canvas. Works accurately on dark banners, colored callout
 * boxes, zebra tables, and scanned PDFs.
 */
export function sampleBoxColors(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  pxX: number,
  pxY: number,
  pxW: number,
  pxH: number
): SampledColors {
  const x0 = Math.max(0, Math.floor(pxX));
  const y0 = Math.max(0, Math.floor(pxY));
  const x1 = Math.min(canvasW - 1, Math.ceil(pxX + pxW));
  const y1 = Math.min(canvasH - 1, Math.ceil(pxY + pxH));

  if (x1 <= x0 || y1 <= y0) {
    return { textHex: '#111827', bgHex: '#ffffff', bgRgb: [255, 255, 255] };
  }

  const pad = 3;
  const rx0 = Math.max(0, x0 - pad);
  const ry0 = Math.max(0, y0 - pad);
  const rx1 = Math.min(canvasW - 1, x1 + pad);
  const ry1 = Math.min(canvasH - 1, y1 + pad);
  const rw = rx1 - rx0 + 1;
  const rh = ry1 - ry0 + 1;

  const imgData = ctx.getImageData(rx0, ry0, rw, rh).data;

  // 1. Collect border ring pixels just outside the text box to determine local background
  const bgR: number[] = [];
  const bgG: number[] = [];
  const bgB: number[] = [];

  const pushPixel = (lx: number, ly: number, arrR: number[], arrG: number[], arrB: number[]) => {
    const idx = (ly * rw + lx) * 4;
    arrR.push(imgData[idx]);
    arrG.push(imgData[idx + 1]);
    arrB.push(imgData[idx + 2]);
  };

  for (let lx = 0; lx < rw; lx += 2) {
    pushPixel(lx, 0, bgR, bgG, bgB);
    pushPixel(lx, rh - 1, bgR, bgG, bgB);
  }
  for (let ly = 0; ly < rh; ly += 2) {
    pushPixel(0, ly, bgR, bgG, bgB);
    pushPixel(rw - 1, ly, bgR, bgG, bgB);
  }

  const bR = median(bgR);
  const bG = median(bgG);
  const bB = median(bgB);

  // 2. Sample interior pixels and find the highest-contrast stroke core pixels for true text color
  const candidates: { dist: number; r: number; g: number; b: number }[] = [];
  const innerX0 = Math.max(0, x0 - rx0);
  const innerY0 = Math.max(0, y0 - ry0);
  const innerX1 = Math.min(rw - 1, x1 - rx0);
  const innerY1 = Math.min(rh - 1, y1 - ry0);
  const step = rw * rh > 20000 ? 2 : 1;

  for (let ly = innerY0; ly <= innerY1; ly += step) {
    for (let lx = innerX0; lx <= innerX1; lx += step) {
      const idx = (ly * rw + lx) * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];
      const dist = Math.hypot(r - bR, g - bG, b - bB);
      if (dist > 28) {
        candidates.push({ dist, r, g, b });
      }
    }
  }

  let tR = bR > 128 ? 20 : 255;
  let tG = bG > 128 ? 24 : 255;
  let tB = bB > 128 ? 32 : 255;

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.dist - a.dist);
    const topCount = Math.max(1, Math.min(candidates.length, Math.ceil(candidates.length * 0.25)));
    const top = candidates.slice(0, topCount);
    tR = median(top.map((p) => p.r));
    tG = median(top.map((p) => p.g));
    tB = median(top.map((p) => p.b));
  }

  return {
    textHex: rgbToHex(tR, tG, tB),
    bgHex: rgbToHex(bR, bG, bB),
    bgRgb: [bR, bG, bB],
  };
}
