import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

let mainWindow: BrowserWindow | null = null;
const pendingFilePaths: string[] = [];

function extractPdfPathFromArgv(argv: string[]): string | null {
  for (const arg of argv.slice(1)) {
    if (!arg.startsWith('-') && /\.pdf$/i.test(arg)) {
      return arg;
    }
  }
  return null;
}

const initialFile = extractPdfPathFromArgv(process.argv);
if (initialFile) pendingFilePaths.push(initialFile);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const pdfPath = extractPdfPathFromArgv(argv);
    if (pdfPath) {
      sendFileToRenderer(pdfPath);
    }
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

async function sendFileToRenderer(filePath: string) {
  if (!mainWindow || mainWindow.webContents.isLoading()) {
    pendingFilePaths.push(filePath);
    return;
  }
  try {
    const buf = await fs.readFile(filePath);
    mainWindow.webContents.send('open-external-file', {
      name: path.basename(filePath),
      filePath,
      bytes: new Uint8Array(buf),
    });
  } catch {
    // File not readable
  }
}

function createWindow() {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, '..', 'dist', 'icon.png')
    : path.join(__dirname, '..', 'build', 'icon.png');

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    frame: false,
    title: 'NovaPDF Pro',
    icon: iconPath,
    backgroundColor: '#eef1f5',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.on('did-finish-load', () => {
    while (pendingFilePaths.length > 0) {
      const nextPath = pendingFilePaths.shift();
      if (nextPath) sendFileToRenderer(nextPath);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/* ---------------- IPC Handlers ---------------- */

ipcMain.handle(
  'dialog:openFiles',
  async (
    _event,
    options?: {
      title?: string;
      filters?: { name: string; extensions: string[] }[];
      multiSelections?: boolean;
    }
  ) => {
    const properties: ('openFile' | 'multiSelections')[] = ['openFile'];
    if (options?.multiSelections) properties.push('multiSelections');
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: options?.title || 'Open Files',
      filters: options?.filters,
      properties,
    });
    if (res.canceled || res.filePaths.length === 0) return [];
    const results = [];
    for (const fp of res.filePaths) {
      const buf = await fs.readFile(fp);
      results.push({
        name: path.basename(fp),
        filePath: fp,
        bytes: new Uint8Array(buf),
      });
    }
    return results;
  }
);

ipcMain.handle(
  'dialog:saveFile',
  async (
    _event,
    options: {
      defaultPath?: string;
      filters?: { name: string; extensions: string[] }[];
      bytes: Uint8Array;
    }
  ) => {
    const res = await dialog.showSaveDialog(mainWindow!, {
      defaultPath: options.defaultPath,
      filters: options.filters,
    });
    if (res.canceled || !res.filePath) {
      return { canceled: true };
    }
    await fs.writeFile(res.filePath, Buffer.from(options.bytes));
    return { canceled: false, filePath: res.filePath };
  }
);

ipcMain.handle('fs:writeDirect', async (_event, filePath: string, bytes: Uint8Array) => {
  await fs.writeFile(filePath, Buffer.from(bytes));
  return true;
});

ipcMain.handle('fs:readDirect', async (_event, filePath: string) => {
  try {
    const buf = await fs.readFile(filePath);
    return {
      name: path.basename(filePath),
      filePath,
      bytes: new Uint8Array(buf),
    };
  } catch {
    return null;
  }
});

ipcMain.handle(
  'dialog:saveFilesToFolder',
  async (_event, files: { name: string; bytes: Uint8Array }[]) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Choose Output Folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return { canceled: true };
    const folderPath = res.filePaths[0];
    for (const f of files) {
      const safeName = path.basename(f.name);
      await fs.writeFile(path.join(folderPath, safeName), Buffer.from(f.bytes));
    }
    return { canceled: false, folderPath, count: files.length };
  }
);

ipcMain.handle(
  'pdf:htmlToPdf',
  async (_event, html: string, options?: { landscape?: boolean }) => {
    const hidden = new BrowserWindow({
      show: false,
      width: 1000,
      height: 1200,
      webPreferences: { offscreen: true },
    });
    try {
      const tmpHtml = path.join(os.tmpdir(), `novapdf_${Date.now()}.html`);
      await fs.writeFile(tmpHtml, html, 'utf-8');
      await hidden.loadFile(tmpHtml);
      const pdfBuffer = await hidden.webContents.printToPDF({
        printBackground: true,
        landscape: Boolean(options?.landscape),
        pageSize: 'A4',
        margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 },
      });
      await fs.unlink(tmpHtml).catch(() => {});
      return new Uint8Array(pdfBuffer);
    } finally {
      hidden.destroy();
    }
  }
);

ipcMain.handle('pdf:print', async (_event, bytes: Uint8Array) => {
  const tmpPdf = path.join(os.tmpdir(), `novapdf_print_${Date.now()}.pdf`);
  await fs.writeFile(tmpPdf, Buffer.from(bytes));
  const printWin = new BrowserWindow({
    show: true,
    width: 900,
    height: 760,
    title: 'Print Preview — NovaPDF Pro',
  });
  await printWin.loadFile(tmpPdf);
  printWin.webContents.once('did-finish-load', () => {
    printWin.webContents.print({}, () => {
      // Cleanup temp file after window closes
    });
  });
  printWin.on('closed', () => {
    fs.unlink(tmpPdf).catch(() => {});
  });
  return true;
});

ipcMain.on('window:minimize', () => mainWindow?.minimize());
ipcMain.on('window:maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('window:close', () => mainWindow?.close());
