export interface OpenedFile {
  name: string;
  filePath: string | null;
  bytes: Uint8Array;
}

export interface FileFilter {
  name: string;
  extensions: string[];
}

export interface ElectronAPI {
  isElectron: boolean;
  platform: string;
  openFiles: (options?: {
    title?: string;
    filters?: FileFilter[];
    multiSelections?: boolean;
  }) => Promise<OpenedFile[]>;
  saveFile: (options: {
    defaultPath?: string;
    filters?: FileFilter[];
    bytes: Uint8Array;
  }) => Promise<{ canceled: boolean; filePath?: string }>;
  writeFileDirect: (filePath: string, bytes: Uint8Array) => Promise<boolean>;
  readFileDirect: (filePath: string) => Promise<OpenedFile | null>;
  saveFilesToFolder: (
    files: { name: string; bytes: Uint8Array }[]
  ) => Promise<{ canceled: boolean; folderPath?: string; count?: number }>;
  htmlToPdf: (html: string, options?: { landscape?: boolean }) => Promise<Uint8Array>;
  printPdf: (bytes: Uint8Array) => Promise<boolean>;
  windowMinimize: () => void;
  windowMaximize: () => void;
  windowClose: () => void;
  onOpenExternalFile: (callback: (file: OpenedFile) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export function isElectronApp(): boolean {
  return Boolean(window.electronAPI?.isElectron);
}

function acceptStringFromFilters(filters?: FileFilter[]): string {
  if (!filters || filters.length === 0) return '*/*';
  return filters
    .flatMap((f) => f.extensions.map((ext) => (ext.startsWith('.') ? ext : `.${ext}`)))
    .join(',');
}

export async function pickFiles(options?: {
  title?: string;
  filters?: FileFilter[];
  multiSelections?: boolean;
}): Promise<OpenedFile[]> {
  if (window.electronAPI) {
    const res = await window.electronAPI.openFiles(options);
    return res.map((f) => ({
      ...f,
      bytes: f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(f.bytes),
    }));
  }

  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = acceptStringFromFilters(options?.filters);
    input.multiple = Boolean(options?.multiSelections);
    input.onchange = async () => {
      const files = Array.from(input.files || []);
      const results: OpenedFile[] = [];
      for (const file of files) {
        const buf = await file.arrayBuffer();
        results.push({
          name: file.name,
          filePath: null,
          bytes: new Uint8Array(buf),
        });
      }
      resolve(results);
    };
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export async function saveBytesAs(options: {
  defaultName: string;
  filters?: FileFilter[];
  bytes: Uint8Array;
  mimeType?: string;
}): Promise<{ canceled: boolean; filePath?: string }> {
  if (window.electronAPI) {
    return window.electronAPI.saveFile({
      defaultPath: options.defaultName,
      filters: options.filters,
      bytes: options.bytes,
    });
  }

  const blob = new Blob([options.bytes.buffer as ArrayBuffer], {
    type: options.mimeType || 'application/octet-stream',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = options.defaultName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { canceled: false, filePath: options.defaultName };
}

export async function saveBytesToPath(filePath: string, bytes: Uint8Array): Promise<boolean> {
  if (window.electronAPI) {
    return window.electronAPI.writeFileDirect(filePath, bytes);
  }
  return false;
}

export async function readFileByPath(filePath: string): Promise<OpenedFile | null> {
  if (window.electronAPI) {
    const res = await window.electronAPI.readFileDirect(filePath);
    if (!res) return null;
    return {
      ...res,
      bytes: res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array(res.bytes),
    };
  }
  return null;
}

export async function saveMultipleFiles(
  files: { name: string; bytes: Uint8Array; mimeType?: string }[]
): Promise<{ canceled: boolean; folderPath?: string; count?: number }> {
  if (window.electronAPI) {
    return window.electronAPI.saveFilesToFolder(
      files.map((f) => ({ name: f.name, bytes: f.bytes }))
    );
  }

  for (const f of files) {
    await saveBytesAs({
      defaultName: f.name,
      bytes: f.bytes,
      mimeType: f.mimeType,
    });
  }
  return { canceled: false, count: files.length };
}

export async function printPdfBytes(bytes: Uint8Array): Promise<void> {
  if (window.electronAPI) {
    await window.electronAPI.printPdf(bytes);
    return;
  }
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const iframe = document.createElement('iframe');
  iframe.style.display = 'none';
  iframe.src = url;
  document.body.appendChild(iframe);
  iframe.onload = () => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      document.body.removeChild(iframe);
      URL.revokeObjectURL(url);
    }, 60_000);
  };
}
