import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  platform: process.platform,
  openFiles: (options?: {
    title?: string;
    filters?: { name: string; extensions: string[] }[];
    multiSelections?: boolean;
  }) => ipcRenderer.invoke('dialog:openFiles', options),
  saveFile: (options: {
    defaultPath?: string;
    filters?: { name: string; extensions: string[] }[];
    bytes: Uint8Array;
  }) => ipcRenderer.invoke('dialog:saveFile', options),
  writeFileDirect: (filePath: string, bytes: Uint8Array) =>
    ipcRenderer.invoke('fs:writeDirect', filePath, bytes),
  readFileDirect: (filePath: string) => ipcRenderer.invoke('fs:readDirect', filePath),
  saveFilesToFolder: (files: { name: string; bytes: Uint8Array }[]) =>
    ipcRenderer.invoke('dialog:saveFilesToFolder', files),
  htmlToPdf: (html: string, options?: { landscape?: boolean }) =>
    ipcRenderer.invoke('pdf:htmlToPdf', html, options),
  printPdf: (bytes: Uint8Array) => ipcRenderer.invoke('pdf:print', bytes),
  windowMinimize: () => ipcRenderer.send('window:minimize'),
  windowMaximize: () => ipcRenderer.send('window:maximize'),
  windowClose: () => ipcRenderer.send('window:close'),
  onOpenExternalFile: (
    callback: (file: { name: string; filePath: string; bytes: Uint8Array }) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      file: { name: string; filePath: string; bytes: Uint8Array }
    ) => callback(file);
    ipcRenderer.on('open-external-file', listener);
    return () => ipcRenderer.removeListener('open-external-file', listener);
  },
});
