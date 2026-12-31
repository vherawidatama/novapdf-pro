import {
  PDFDocument,
  StandardFonts,
  rgb,
  degrees,
  PDFCheckBox,
  PDFDropdown,
  PDFTextField,
  type PDFFont,
} from '@cantoo/pdf-lib';
import type {
  DocumentMetadata,
  HeaderFooterOptions,
  PdfAnnotation,
  SecurityOptions,
  WatermarkOptions,
} from '../types/pdf';
import { hexToRgbNormalized, parsePageRange } from '../utils/id';

async function loadEditablePdf(bytes: Uint8Array, password?: string): Promise<PDFDocument> {
  return PDFDocument.load(bytes, {
    password: password || undefined,
    ignoreEncryption: !password,
    updateMetadata: false,
  });
}

async function resolveFont(
  doc: PDFDocument,
  family: PdfAnnotation['fontFamily'] = 'Helvetica',
  bold = false,
  italic = false
): Promise<PDFFont> {
  if (family === 'TimesRoman') {
    if (bold && italic) return doc.embedFont(StandardFonts.TimesRomanBoldItalic);
    if (bold) return doc.embedFont(StandardFonts.TimesRomanBold);
    if (italic) return doc.embedFont(StandardFonts.TimesRomanItalic);
    return doc.embedFont(StandardFonts.TimesRoman);
  }
  if (family === 'Courier') {
    if (bold && italic) return doc.embedFont(StandardFonts.CourierBoldOblique);
    if (bold) return doc.embedFont(StandardFonts.CourierBold);
    if (italic) return doc.embedFont(StandardFonts.CourierOblique);
    return doc.embedFont(StandardFonts.Courier);
  }
  if (bold && italic) return doc.embedFont(StandardFonts.HelveticaBoldOblique);
  if (bold) return doc.embedFont(StandardFonts.HelveticaBold);
  if (italic) return doc.embedFont(StandardFonts.HelveticaOblique);
  return doc.embedFont(StandardFonts.Helvetica);
}

async function dataUrlToBytes(dataUrl: string): Promise<{ bytes: Uint8Array; isPng: boolean }> {
  const isPng = dataUrl.startsWith('data:image/png');
  const res = await fetch(dataUrl);
  const buf = await res.arrayBuffer();
  return { bytes: new Uint8Array(buf), isPng };
}

export async function createBlankPdf(
  width = 595.28,
  height = 841.89,
  pagesCount = 1
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('Untitled Document');
  doc.setCreator('NovaPDF Pro');
  doc.setProducer('NovaPDF Pro PDF Engine');
  for (let i = 0; i < Math.max(1, pagesCount); i++) {
    doc.addPage([width, height]);
  }
  return doc.save({ useObjectStreams: true });
}

export async function commitAnnotationsAndForms(
  bytes: Uint8Array,
  annotations: PdfAnnotation[],
  formValues: Record<string, string | boolean>,
  options?: { password?: string; flattenForms?: boolean }
): Promise<Uint8Array> {
  const doc = await loadEditablePdf(bytes, options?.password);
  const pages = doc.getPages();
  const form = doc.getForm();

  // 1. Update existing AcroForm field values
  for (const [name, val] of Object.entries(formValues)) {
    try {
      const field = form.getFieldMaybe(name);
      if (!field) continue;
      if (field instanceof PDFTextField && typeof val === 'string') {
        field.setText(val);
      } else if (field instanceof PDFCheckBox && typeof val === 'boolean') {
        if (val) field.check();
        else field.uncheck();
      } else if (field instanceof PDFDropdown && typeof val === 'string') {
        field.select(val);
      }
    } catch {
      // Ignore individual incompatible field
    }
  }

  // 2. Burn annotations and create new form fields
  const defaultFont = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);

  for (const ann of annotations) {
    const page = pages[ann.pageIndex];
    if (!page) continue;
    const { width: pw, height: ph } = page.getSize();

    const x = ann.x * pw;
    const w = ann.width * pw;
    const h = ann.height * ph;
    // PDF coordinates originate at bottom-left
    const yBottom = ph - (ann.y + ann.height) * ph;
    const yTop = ph - ann.y * ph;

    const c = hexToRgbNormalized(ann.color || '#f59e0b');
    const color = rgb(c.r, c.g, c.b);

    switch (ann.type) {
      case 'highlight': {
        page.drawRectangle({
          x,
          y: yBottom,
          width: Math.max(w, 4),
          height: Math.max(h, 4),
          color,
          opacity: ann.opacity ?? 0.35,
        });
        break;
      }

      case 'underline': {
        page.drawLine({
          start: { x, y: yBottom + 1.5 },
          end: { x: x + w, y: yBottom + 1.5 },
          thickness: Math.max(1.5, ann.strokeWidth || 2),
          color,
          opacity: ann.opacity ?? 0.9,
        });
        break;
      }

      case 'strikethrough': {
        const midY = yBottom + h / 2;
        page.drawLine({
          start: { x, y: midY },
          end: { x: x + w, y: midY },
          thickness: Math.max(1.5, ann.strokeWidth || 2),
          color,
          opacity: ann.opacity ?? 0.9,
        });
        break;
      }

      case 'pen': {
        const pts = ann.points || [];
        for (let i = 1; i < pts.length; i++) {
          page.drawLine({
            start: { x: pts[i - 1].x * pw, y: ph - pts[i - 1].y * ph },
            end: { x: pts[i].x * pw, y: ph - pts[i].y * ph },
            thickness: Math.max(1, ann.strokeWidth || 2),
            color,
            opacity: ann.opacity ?? 1,
          });
        }
        break;
      }

      case 'rect': {
        const fill =
          ann.fillColor && ann.fillColor !== 'transparent'
            ? hexToRgbNormalized(ann.fillColor)
            : null;
        page.drawRectangle({
          x,
          y: yBottom,
          width: Math.max(w, 2),
          height: Math.max(h, 2),
          borderColor: color,
          borderWidth: Math.max(1, ann.strokeWidth || 2),
          color: fill ? rgb(fill.r, fill.g, fill.b) : undefined,
          opacity: fill ? ann.opacity ?? 0.25 : undefined,
          borderOpacity: ann.opacity ?? 1,
        });
        break;
      }

      case 'ellipse': {
        const fill =
          ann.fillColor && ann.fillColor !== 'transparent'
            ? hexToRgbNormalized(ann.fillColor)
            : null;
        page.drawEllipse({
          x: x + w / 2,
          y: yBottom + h / 2,
          xScale: Math.max(w / 2, 2),
          yScale: Math.max(h / 2, 2),
          borderColor: color,
          borderWidth: Math.max(1, ann.strokeWidth || 2),
          color: fill ? rgb(fill.r, fill.g, fill.b) : undefined,
          opacity: fill ? ann.opacity ?? 0.25 : undefined,
          borderOpacity: ann.opacity ?? 1,
        });
        break;
      }

      case 'line':
      case 'arrow': {
        const pts = ann.points;
        const x1 = pts && pts.length >= 2 ? pts[0].x * pw : x;
        const y1 = pts && pts.length >= 2 ? ph - pts[0].y * ph : yTop;
        const x2 = pts && pts.length >= 2 ? pts[pts.length - 1].x * pw : x + w;
        const y2 = pts && pts.length >= 2 ? ph - pts[pts.length - 1].y * ph : yBottom;
        const thickness = Math.max(1.5, ann.strokeWidth || 2);

        page.drawLine({
          start: { x: x1, y: y1 },
          end: { x: x2, y: y2 },
          thickness,
          color,
          opacity: ann.opacity ?? 1,
        });

        if (ann.type === 'arrow') {
          const angle = Math.atan2(y2 - y1, x2 - x1);
          const headLen = Math.max(10, thickness * 4);
          const a1 = angle + Math.PI * 0.82;
          const a2 = angle - Math.PI * 0.82;
          page.drawLine({
            start: { x: x2, y: y2 },
            end: { x: x2 + Math.cos(a1) * headLen, y: y2 + Math.sin(a1) * headLen },
            thickness,
            color,
          });
          page.drawLine({
            start: { x: x2, y: y2 },
            end: { x: x2 + Math.cos(a2) * headLen, y: y2 + Math.sin(a2) * headLen },
            thickness,
            color,
          });
        }
        break;
      }

      case 'redact': {
        page.drawRectangle({
          x,
          y: yBottom,
          width: Math.max(w, 4),
          height: Math.max(h, 4),
          color: rgb(0, 0, 0),
          opacity: 1,
        });
        break;
      }

      case 'whiteout': {
        page.drawRectangle({
          x,
          y: yBottom,
          width: Math.max(w, 4),
          height: Math.max(h, 4),
          color: rgb(1, 1, 1),
          opacity: 1,
        });
        break;
      }

      case 'text':
      case 'edit-text': {
        if (ann.type === 'edit-text') {
          const bg = hexToRgbNormalized(ann.coverColor || '#ffffff');
          const ox = (ann.origX ?? ann.x) * pw;
          const ow = (ann.origWidth ?? ann.width) * pw;
          const oh = (ann.origHeight ?? ann.height) * ph;
          const oyBottom = ph - ((ann.origY ?? ann.y) + (ann.origHeight ?? ann.height)) * ph;
          page.drawRectangle({
            x: ox - 1,
            y: oyBottom - 1,
            width: Math.max(ow + 2, 8),
            height: Math.max(oh + 2, 8),
            color: rgb(bg.r, bg.g, bg.b),
            opacity: 1,
          });
        }
        const font = await resolveFont(doc, ann.fontFamily, ann.fontBold, ann.fontItalic);
        const fontSize = ann.fontSize || 13;
        const lines = (ann.text || '').split('\n');
        let cursorY = yTop - fontSize * 0.88;
        const boxW = Math.max(w, 20);
        for (const line of lines) {
          const trimmed = line.trim();
          const lineW = font.widthOfTextAtSize(line, fontSize);
          if (ann.textAlign === 'justify' && trimmed) {
            const words = trimmed.split(/\s+/);
            if (words.length >= 2) {
              const wordsW = words.reduce((s, wd) => s + font.widthOfTextAtSize(wd, fontSize), 0);
              const gap = (boxW - wordsW) / (words.length - 1);
              if (gap > 0 && gap < fontSize * 2.5) {
                let wx = x;
                for (const wd of words) {
                  page.drawText(wd, {
                    x: wx,
                    y: cursorY,
                    size: fontSize,
                    font,
                    color,
                    opacity: ann.opacity ?? 1,
                  });
                  wx += font.widthOfTextAtSize(wd, fontSize) + gap;
                }
                cursorY -= fontSize * 1.2;
                continue;
              }
            }
          }
          let drawX = x;
          if (ann.textAlign === 'center') drawX = x + Math.max(0, (boxW - lineW) / 2);
          else if (ann.textAlign === 'right') drawX = x + Math.max(0, boxW - lineW);

          page.drawText(line, {
            x: drawX,
            y: cursorY,
            size: fontSize,
            font,
            color,
            opacity: ann.opacity ?? 1,
          });
          cursorY -= fontSize * 1.2;
        }
        break;
      }

      case 'note': {
        // Draw crisp sticky note marker & optional callout box
        page.drawRectangle({
          x,
          y: yTop - 18,
          width: 18,
          height: 18,
          color: rgb(0.98, 0.78, 0.14),
          borderColor: rgb(0.75, 0.52, 0.04),
          borderWidth: 1,
        });
        if (ann.text?.trim()) {
          const label = ann.text.trim().slice(0, 120);
          const boxW = Math.min(200, Math.max(80, label.length * 5.2 + 16));
          page.drawRectangle({
            x: Math.min(x + 22, pw - boxW - 8),
            y: Math.max(8, yTop - 32),
            width: boxW,
            height: 30,
            color: rgb(1, 0.98, 0.86),
            borderColor: rgb(0.85, 0.68, 0.15),
            borderWidth: 0.75,
          });
          page.drawText(label.slice(0, 40), {
            x: Math.min(x + 28, pw - boxW - 2),
            y: Math.max(18, yTop - 20),
            size: 8.5,
            font: defaultFont,
            color: rgb(0.2, 0.15, 0.02),
          });
        }
        break;
      }

      case 'stamp': {
        const label = (ann.stampLabel || ann.text || 'APPROVED').toUpperCase();
        const borderW = 2.5;
        page.drawRectangle({
          x,
          y: yBottom,
          width: Math.max(w, 90),
          height: Math.max(h, 30),
          borderColor: color,
          borderWidth: borderW,
          opacity: 0.12,
          color,
          borderOpacity: ann.opacity ?? 0.9,
        });
        const stampSize = Math.max(10, Math.min(h * 0.48, 22));
        const textW = boldFont.widthOfTextAtSize(label, stampSize);
        page.drawText(label, {
          x: x + Math.max(6, (w - textW) / 2),
          y: yBottom + (h - stampSize) / 2 + 2,
          size: stampSize,
          font: boldFont,
          color,
          opacity: ann.opacity ?? 0.9,
        });
        break;
      }

      case 'image':
      case 'signature': {
        if (!ann.imageDataUrl) break;
        try {
          const { bytes: imgBytes, isPng } = await dataUrlToBytes(ann.imageDataUrl);
          const embedded = isPng ? await doc.embedPng(imgBytes) : await doc.embedJpg(imgBytes);
          page.drawImage(embedded, {
            x,
            y: yBottom,
            width: Math.max(w, 20),
            height: Math.max(h, 12),
            opacity: ann.opacity ?? 1,
          });
        } catch {
          // Skip invalid image
        }
        break;
      }

      case 'form-text': {
        const fieldName = ann.fieldName || `TextField_${ann.id.slice(-6)}`;
        try {
          const tf = form.createTextField(fieldName);
          if (ann.fieldValue) tf.setText(ann.fieldValue);
          tf.addToPage(page, {
            x,
            y: yBottom,
            width: Math.max(w, 80),
            height: Math.max(h, 20),
            borderWidth: 1,
            borderColor: rgb(0.25, 0.35, 0.55),
            backgroundColor: rgb(0.95, 0.97, 1),
          });
        } catch {
          // Duplicate name fallback
        }
        break;
      }

      case 'form-checkbox': {
        const fieldName = ann.fieldName || `CheckBox_${ann.id.slice(-6)}`;
        try {
          const cb = form.createCheckBox(fieldName);
          if (ann.checked) cb.check();
          cb.addToPage(page, {
            x,
            y: yBottom,
            width: Math.max(w, 16),
            height: Math.max(h, 16),
            borderWidth: 1,
            borderColor: rgb(0.25, 0.35, 0.55),
            backgroundColor: rgb(0.95, 0.97, 1),
          });
        } catch {
          // Skip duplicate
        }
        break;
      }

      case 'form-dropdown': {
        const fieldName = ann.fieldName || `Dropdown_${ann.id.slice(-6)}`;
        try {
          const dd = form.createDropdown(fieldName);
          const opts = ann.options && ann.options.length > 0 ? ann.options : ['Option 1', 'Option 2', 'Option 3'];
          dd.addOptions(opts);
          if (ann.fieldValue && opts.includes(ann.fieldValue)) {
            dd.select(ann.fieldValue);
          }
          dd.addToPage(page, {
            x,
            y: yBottom,
            width: Math.max(w, 100),
            height: Math.max(h, 22),
            borderWidth: 1,
            borderColor: rgb(0.25, 0.35, 0.55),
            backgroundColor: rgb(0.95, 0.97, 1),
          });
        } catch {
          // Skip duplicate
        }
        break;
      }
    }
  }

  if (options?.flattenForms) {
    try {
      form.flatten();
    } catch {
      // Ignore if no forms exist
    }
  }

  return doc.save({ useObjectStreams: true });
}

export async function applyWatermark(
  bytes: Uint8Array,
  opts: WatermarkOptions,
  password?: string
): Promise<Uint8Array> {
  const doc = await loadEditablePdf(bytes, password);
  const pages = doc.getPages();
  const targetIndices = parsePageRange(opts.pageRange, pages.length);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const c = hexToRgbNormalized(opts.color || '#64748b');

  let embeddedImg = null;
  if (opts.type === 'image' && opts.imageDataUrl) {
    const { bytes: imgBytes, isPng } = await dataUrlToBytes(opts.imageDataUrl);
    embeddedImg = isPng ? await doc.embedPng(imgBytes) : await doc.embedJpg(imgBytes);
  }

  for (const idx of targetIndices) {
    const page = pages[idx];
    if (!page) continue;
    const { width, height } = page.getSize();

    if (opts.type === 'image' && embeddedImg) {
      const dims = embeddedImg.scaleToFit(width * 0.45, height * 0.45);
      page.drawImage(embeddedImg, {
        x: (width - dims.width) / 2,
        y: (height - dims.height) / 2,
        width: dims.width,
        height: dims.height,
        opacity: opts.opacity,
        rotate: degrees(opts.rotation),
      });
    } else {
      const text = opts.text || 'CONFIDENTIAL';
      const fontSize = Math.max(10, opts.fontSize || 48);
      const textW = font.widthOfTextAtSize(text, fontSize);

      if (opts.position === 'tile') {
        for (let ty = 80; ty < height; ty += 190) {
          for (let tx = 40; tx < width; tx += Math.max(180, textW + 60)) {
            page.drawText(text, {
              x: tx,
              y: ty,
              size: Math.min(fontSize, 32),
              font,
              color: rgb(c.r, c.g, c.b),
              opacity: opts.opacity,
              rotate: degrees(opts.rotation),
            });
          }
        }
      } else {
        const yPos =
          opts.position === 'top'
            ? height - 90
            : opts.position === 'bottom'
              ? 60
              : height / 2 - fontSize / 2;
        page.drawText(text, {
          x: Math.max(20, (width - textW) / 2),
          y: yPos,
          size: fontSize,
          font,
          color: rgb(c.r, c.g, c.b),
          opacity: opts.opacity,
          rotate: degrees(opts.rotation),
        });
      }
    }
  }

  return doc.save({ useObjectStreams: true });
}

export async function applyHeaderFooter(
  bytes: Uint8Array,
  opts: HeaderFooterOptions,
  filename: string,
  password?: string
): Promise<Uint8Array> {
  const doc = await loadEditablePdf(bytes, password);
  const pages = doc.getPages();
  const targetIndices = parsePageRange(opts.pageRange, pages.length);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const c = hexToRgbNormalized(opts.color || '#334155');
  const fontSize = Math.max(7, opts.fontSize || 10);
  const margin = Math.max(14, opts.margin || 28);
  const today = new Date().toLocaleDateString();

  const renderTemplate = (tpl: string, pageNum: number, total: number, seq: number): string => {
    if (!tpl) return '';
    const batesNum = String(opts.startNumber + seq).padStart(opts.batesDigits || 6, '0');
    return tpl
      .replace(/\{page\}/gi, String(pageNum))
      .replace(/\{total\}/gi, String(total))
      .replace(/\{date\}/gi, today)
      .replace(/\{filename\}/gi, filename)
      .replace(/\{bates\}/gi, `${opts.batesPrefix || ''}${batesNum}`);
  };

  targetIndices.forEach((idx, seq) => {
    const page = pages[idx];
    if (!page) return;
    const { width, height } = page.getSize();
    const pageNum = idx + 1;
    const total = pages.length;

    const drawAligned = (text: string, y: number, align: 'left' | 'center' | 'right') => {
      if (!text.trim()) return;
      const tw = font.widthOfTextAtSize(text, fontSize);
      let x = margin;
      if (align === 'center') x = (width - tw) / 2;
      else if (align === 'right') x = width - margin - tw;
      page.drawText(text, {
        x: Math.max(8, x),
        y,
        size: fontSize,
        font,
        color: rgb(c.r, c.g, c.b),
      });
    };

    const headerY = height - margin;
    const footerY = margin - fontSize * 0.3;

    drawAligned(renderTemplate(opts.headerLeft, pageNum, total, seq), headerY, 'left');
    drawAligned(renderTemplate(opts.headerCenter, pageNum, total, seq), headerY, 'center');
    drawAligned(renderTemplate(opts.headerRight, pageNum, total, seq), headerY, 'right');

    drawAligned(renderTemplate(opts.footerLeft, pageNum, total, seq), footerY, 'left');
    drawAligned(renderTemplate(opts.footerCenter, pageNum, total, seq), footerY, 'center');
    drawAligned(renderTemplate(opts.footerRight, pageNum, total, seq), footerY, 'right');
  });

  return doc.save({ useObjectStreams: true });
}

export async function encryptPdf(
  bytes: Uint8Array,
  security: SecurityOptions,
  currentPassword?: string
): Promise<Uint8Array> {
  const doc = await loadEditablePdf(bytes, currentPassword);
  doc.encrypt({
    userPassword: security.userPassword || undefined,
    ownerPassword: security.ownerPassword || security.userPassword || undefined,
    algorithm: 'AES-256',
    permissions: {
      printing: security.allowPrint ? 'highResolution' : false,
      copying: security.allowCopy,
      modifying: security.allowModify,
      annotating: security.allowAnnotate,
      fillingForms: security.allowAnnotate,
      documentAssembly: security.allowModify,
      contentAccessibility: security.allowCopy,
    },
  });
  return doc.save({ useObjectStreams: false });
}

export async function removePdfEncryption(
  bytes: Uint8Array,
  currentPassword?: string
): Promise<Uint8Array> {
  const srcDoc = await loadEditablePdf(bytes, currentPassword);
  const newDoc = await PDFDocument.create();
  const copied = await newDoc.copyPages(srcDoc, srcDoc.getPageIndices());
  copied.forEach((p) => newDoc.addPage(p));
  if (srcDoc.getTitle()) newDoc.setTitle(srcDoc.getTitle()!);
  if (srcDoc.getAuthor()) newDoc.setAuthor(srcDoc.getAuthor()!);
  return newDoc.save({ useObjectStreams: true });
}

export async function updatePdfMetadata(
  bytes: Uint8Array,
  meta: Partial<DocumentMetadata>,
  password?: string
): Promise<Uint8Array> {
  const doc = await loadEditablePdf(bytes, password);
  if (meta.title !== undefined) doc.setTitle(meta.title);
  if (meta.author !== undefined) doc.setAuthor(meta.author);
  if (meta.subject !== undefined) doc.setSubject(meta.subject);
  if (meta.keywords !== undefined) {
    doc.setKeywords(
      meta.keywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
    );
  }
  if (meta.creator !== undefined) doc.setCreator(meta.creator);
  if (meta.producer !== undefined) doc.setProducer(meta.producer);
  return doc.save({ useObjectStreams: true });
}

export async function sanitizePdfMetadata(
  bytes: Uint8Array,
  password?: string
): Promise<Uint8Array> {
  const doc = await loadEditablePdf(bytes, password);
  doc.setTitle('');
  doc.setAuthor('');
  doc.setSubject('');
  doc.setKeywords([]);
  doc.setCreator('');
  doc.setProducer('');
  return doc.save({ useObjectStreams: true });
}
