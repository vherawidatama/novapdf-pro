export type RibbonTabId =
  | 'home'
  | 'convert'
  | 'edit'
  | 'layout'
  | 'review'
  | 'forms'
  | 'protect';

export type SidebarTabId = 'thumbnails' | 'bookmarks' | 'comments' | 'info';

export type ToolMode =
  | 'select'
  | 'hand'
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'pen'
  | 'note'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'text'
  | 'edit-text'
  | 'image'
  | 'signature'
  | 'stamp'
  | 'redact'
  | 'whiteout'
  | 'form-text'
  | 'form-checkbox'
  | 'form-dropdown';

export type ViewMode = 'continuous' | 'single' | 'two-page';

export type StampPreset =
  | 'APPROVED'
  | 'CONFIDENTIAL'
  | 'DRAFT'
  | 'FINAL'
  | 'REJECTED'
  | 'REVIEWED'
  | 'PAID'
  | 'CUSTOM';

export interface Point {
  x: number; // Normalized 0..1 relative to page width
  y: number; // Normalized 0..1 relative to page height
}

export interface PdfAnnotation {
  id: string;
  pageIndex: number; // 0-based
  type:
    | 'highlight'
    | 'underline'
    | 'strikethrough'
    | 'pen'
    | 'note'
    | 'rect'
    | 'ellipse'
    | 'line'
    | 'arrow'
    | 'text'
    | 'edit-text'
    | 'image'
    | 'signature'
    | 'stamp'
    | 'redact'
    | 'whiteout'
    | 'form-text'
    | 'form-checkbox'
    | 'form-dropdown';
  // Normalized coordinates (0..1 relative to unscaled page dimensions)
  x: number;
  y: number;
  width: number;
  height: number;
  // Optional freehand / line points (normalized 0..1)
  points?: Point[];
  // Styling
  color: string;
  fillColor?: string;
  opacity: number;
  strokeWidth: number;
  // Text & Note properties
  text?: string;
  fontSize?: number;
  fontFamily?: 'Helvetica' | 'TimesRoman' | 'Courier';
  cssFontFamily?: string;
  loadedFontName?: string;
  rawFontName?: string;
  fontBold?: boolean;
  fontItalic?: boolean;
  textAlign?: 'left' | 'center' | 'right' | 'justify';
  author?: string;
  createdAt?: string;
  // Image / Signature data URL (PNG/JPEG)
  imageDataUrl?: string;
  // Stamp label
  stampLabel?: string;
  // Form field properties
  fieldName?: string;
  fieldValue?: string;
  checked?: boolean;
  options?: string[];
  // Edit-text background cover color & exact original footprint to erase
  coverColor?: string;
  origX?: number;
  origY?: number;
  origWidth?: number;
  origHeight?: number;
}

export interface PdfFormFieldOverlay {
  id: string;
  name: string;
  pageIndex: number;
  type: 'text' | 'checkbox' | 'dropdown' | 'radio';
  // Normalized coordinates 0..1
  x: number;
  y: number;
  width: number;
  height: number;
  value: string;
  checked?: boolean;
  options?: string[];
  readOnly?: boolean;
}

export interface PdfOutlineItem {
  title: string;
  pageIndex: number | null;
  children: PdfOutlineItem[];
}

export interface PdfTextSpan {
  str: string;
  // Normalized coordinates 0..1 (top-left origin)
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  pageIndex: number;
  fontFamily?: 'Helvetica' | 'TimesRoman' | 'Courier';
  wordFamily?: string;
  loadedFontName?: string;
  fontBold?: boolean;
  fontItalic?: boolean;
  rawFontName?: string;
}

export interface SearchMatch {
  pageIndex: number;
  spanIndex: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DocumentMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  pageCount: number;
  fileSize: number;
  isEncrypted: boolean;
}

export interface SavedSignature {
  id: string;
  name: string;
  dataUrl: string;
  createdAt: string;
}

export interface WatermarkOptions {
  type: 'text' | 'image';
  text: string;
  imageDataUrl?: string;
  fontSize: number;
  color: string;
  opacity: number;
  rotation: number;
  position: 'center' | 'top' | 'bottom' | 'tile';
  pageRange: string; // 'all' or '1-3,5'
}

export interface HeaderFooterOptions {
  headerLeft: string;
  headerCenter: string;
  headerRight: string;
  footerLeft: string;
  footerCenter: string;
  footerRight: string;
  fontSize: number;
  color: string;
  margin: number;
  startNumber: number;
  batesPrefix: string;
  batesDigits: number;
  pageRange: string;
}

export interface SecurityOptions {
  userPassword: string;
  ownerPassword: string;
  allowPrint: boolean;
  allowCopy: boolean;
  allowModify: boolean;
  allowAnnotate: boolean;
}

export interface CompressOptions {
  level: 'lossless' | 'medium' | 'strong' | 'extreme';
  dpi: number;
  jpegQuality: number;
}

export interface PdfTabDocument {
  id: string;
  title: string;
  filePath: string | null;
  bytes: Uint8Array;
  password?: string;
  pageCount: number;
  currentPage: number; // 1-based
  zoom: number; // 0.25 .. 4.0
  viewMode: ViewMode;
  annotations: PdfAnnotation[];
  undoStack: PdfAnnotation[][];
  redoStack: PdfAnnotation[][];
  formValues: Record<string, string | boolean>;
  dirty: boolean;
  metadata: DocumentMetadata;
  outline: PdfOutlineItem[];
  version: number; // bumped whenever underlying PDF bytes mutate
}

export interface RecentFileEntry {
  name: string;
  path: string | null;
  openedAt: string;
  pageCount: number;
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  detail?: string;
}
