import { PDFDocument, degrees } from '@cantoo/pdf-lib';
import { parsePageRange } from '../utils/id';

async function loadDoc(bytes: Uint8Array, password?: string): Promise<PDFDocument> {
  return PDFDocument.load(bytes, {
    password: password || undefined,
    ignoreEncryption: !password,
    updateMetadata: false,
  });
}

export async function mergePdfs(pdfBytesList: Uint8Array[]): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  merged.setCreator('NovaPDF Pro');
  for (const bytes of pdfBytesList) {
    const src = await loadDoc(bytes);
    const copiedPages = await merged.copyPages(src, src.getPageIndices());
    copiedPages.forEach((p) => merged.addPage(p));
  }
  return merged.save({ useObjectStreams: true });
}

export async function reorderPages(
  bytes: Uint8Array,
  newOrderZeroBased: number[],
  password?: string
): Promise<Uint8Array> {
  const src = await loadDoc(bytes, password);
  const out = await PDFDocument.create();
  const validOrder = newOrderZeroBased.filter((i) => i >= 0 && i < src.getPageCount());
  const copied = await out.copyPages(src, validOrder);
  copied.forEach((p) => out.addPage(p));
  if (src.getTitle()) out.setTitle(src.getTitle()!);
  return out.save({ useObjectStreams: true });
}

export async function rotatePages(
  bytes: Uint8Array,
  pageIndices: number[],
  deltaDegrees: 90 | -90 | 180,
  password?: string
): Promise<Uint8Array> {
  const doc = await loadDoc(bytes, password);
  const pages = doc.getPages();
  for (const idx of pageIndices) {
    const page = pages[idx];
    if (!page) continue;
    const current = page.getRotation().angle;
    const next = ((current + deltaDegrees) % 360 + 360) % 360;
    page.setRotation(degrees(next));
  }
  return doc.save({ useObjectStreams: true });
}

export async function deletePages(
  bytes: Uint8Array,
  pageIndicesToDelete: number[],
  password?: string
): Promise<Uint8Array> {
  const doc = await loadDoc(bytes, password);
  const total = doc.getPageCount();
  const toDelete = new Set(pageIndicesToDelete);
  if (toDelete.size >= total) {
    throw new Error('Cannot delete all pages from a PDF document.');
  }
  const descending = Array.from(toDelete).sort((a, b) => b - a);
  for (const idx of descending) {
    if (idx >= 0 && idx < doc.getPageCount()) {
      doc.removePage(idx);
    }
  }
  return doc.save({ useObjectStreams: true });
}

export async function extractPages(
  bytes: Uint8Array,
  pageIndices: number[],
  password?: string
): Promise<Uint8Array> {
  const src = await loadDoc(bytes, password);
  const out = await PDFDocument.create();
  const sorted = Array.from(new Set(pageIndices))
    .filter((i) => i >= 0 && i < src.getPageCount())
    .sort((a, b) => a - b);
  if (sorted.length === 0) {
    throw new Error('No valid pages selected to extract.');
  }
  const copied = await out.copyPages(src, sorted);
  copied.forEach((p) => out.addPage(p));
  return out.save({ useObjectStreams: true });
}

export async function splitPdfByRanges(
  bytes: Uint8Array,
  ranges: string[],
  baseName: string,
  password?: string
): Promise<{ name: string; bytes: Uint8Array }[]> {
  const src = await loadDoc(bytes, password);
  const total = src.getPageCount();
  const outputs: { name: string; bytes: Uint8Array }[] = [];

  for (let i = 0; i < ranges.length; i++) {
    const indices = parsePageRange(ranges[i], total);
    if (indices.length === 0) continue;
    const partDoc = await PDFDocument.create();
    const copied = await partDoc.copyPages(src, indices);
    copied.forEach((p) => partDoc.addPage(p));
    outputs.push({
      name: `${baseName}_part${i + 1}_p${indices[0] + 1}-${indices[indices.length - 1] + 1}.pdf`,
      bytes: await partDoc.save({ useObjectStreams: true }),
    });
  }

  return outputs;
}

export async function splitPdfEveryNPages(
  bytes: Uint8Array,
  chunkSize: number,
  baseName: string,
  password?: string
): Promise<{ name: string; bytes: Uint8Array }[]> {
  const src = await loadDoc(bytes, password);
  const total = src.getPageCount();
  const step = Math.max(1, Math.floor(chunkSize));
  const outputs: { name: string; bytes: Uint8Array }[] = [];

  for (let start = 0; start < total; start += step) {
    const end = Math.min(total, start + step);
    const indices = Array.from({ length: end - start }, (_, k) => start + k);
    const partDoc = await PDFDocument.create();
    const copied = await partDoc.copyPages(src, indices);
    copied.forEach((p) => partDoc.addPage(p));
    outputs.push({
      name: `${baseName}_p${start + 1}-${end}.pdf`,
      bytes: await partDoc.save({ useObjectStreams: true }),
    });
  }
  return outputs;
}

export async function insertBlankPage(
  bytes: Uint8Array,
  insertAtIndex: number,
  size: 'A4' | 'Letter' | 'Legal' | 'Match' = 'Match',
  password?: string
): Promise<Uint8Array> {
  const doc = await loadDoc(bytes, password);
  let width = 595.28;
  let height = 841.89;
  if (size === 'Letter') {
    width = 612;
    height = 792;
  } else if (size === 'Legal') {
    width = 612;
    height = 1008;
  } else if (size === 'Match' && doc.getPageCount() > 0) {
    const refPage = doc.getPage(Math.min(Math.max(0, insertAtIndex - 1), doc.getPageCount() - 1));
    const s = refPage.getSize();
    width = s.width;
    height = s.height;
  }
  const idx = Math.max(0, Math.min(insertAtIndex, doc.getPageCount()));
  doc.insertPage(idx, [width, height]);
  return doc.save({ useObjectStreams: true });
}

export async function insertPdfPages(
  targetBytes: Uint8Array,
  sourceBytes: Uint8Array,
  insertAtIndex: number,
  password?: string
): Promise<Uint8Array> {
  const target = await loadDoc(targetBytes, password);
  const source = await loadDoc(sourceBytes);
  const copied = await target.copyPages(source, source.getPageIndices());
  let idx = Math.max(0, Math.min(insertAtIndex, target.getPageCount()));
  for (const page of copied) {
    target.insertPage(idx, page);
    idx++;
  }
  return target.save({ useObjectStreams: true });
}

export async function cropPages(
  bytes: Uint8Array,
  marginsPt: { top: number; right: number; bottom: number; left: number },
  pageRange: string,
  password?: string
): Promise<Uint8Array> {
  const doc = await loadDoc(bytes, password);
  const pages = doc.getPages();
  const targetIndices = parsePageRange(pageRange, pages.length);

  for (const idx of targetIndices) {
    const page = pages[idx];
    if (!page) continue;
    const { width, height } = page.getSize();
    const newX = Math.max(0, marginsPt.left);
    const newY = Math.max(0, marginsPt.bottom);
    const newW = Math.max(72, width - marginsPt.left - marginsPt.right);
    const newH = Math.max(72, height - marginsPt.top - marginsPt.bottom);
    page.setCropBox(newX, newY, newW, newH);
    page.setMediaBox(newX, newY, newW, newH);
  }
  return doc.save({ useObjectStreams: true });
}
