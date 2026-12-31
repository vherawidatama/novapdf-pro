import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { CheckCircle2, AlertTriangle, Info, XCircle } from 'lucide-react';
import type {
  PdfAnnotation,
  PdfTabDocument,
  RecentFileEntry,
  RibbonTabId,
  SearchMatch,
  SidebarTabId,
  StampPreset,
  ToastMessage,
  ToolMode,
} from './types/pdf';
import { createId, formatBytes, parsePageRange } from './utils/id';
import {
  pickFiles,
  printPdfBytes,
  readFileByPath,
  saveBytesAs,
  saveBytesToPath,
  saveMultipleFiles,
} from './utils/electronBridge';
import {
  extractMetadataAndOutline,
  loadPdfProxy,
  PasswordRequiredError,
  searchDocumentText,
} from './engine/pdfRenderer';
import {
  applyHeaderFooter,
  applyWatermark,
  commitAnnotationsAndForms,
  createBlankPdf,
  encryptPdf,
  removePdfEncryption,
  sanitizePdfMetadata,
  updatePdfMetadata,
} from './engine/pdfEditor';
import {
  cropPages,
  deletePages,
  extractPages,
  insertBlankPage,
  insertPdfPages,
  mergePdfs,
  reorderPages,
  rotatePages,
  splitPdfByRanges,
  splitPdfEveryNPages,
} from './engine/pdfOrganizer';
import {
  compressPdf,
  convertAnyToPdf,
  convertImagesToPdf,
  convertPdfToDocx,
  convertPdfToImages,
  convertPdfToText,
  convertPdfToXlsx,
} from './engine/pdfConverter';
import { runPdfOcr } from './engine/pdfOcr';
import { generateSamplePdf } from './engine/samplePdf';
import { TitleBar } from './components/TitleBar';
import { RibbonToolbar } from './components/RibbonToolbar';
import { LeftSidebar } from './components/LeftSidebar';
import { PdfViewport } from './components/PdfViewport';
import { PropertiesPanel } from './components/PropertiesPanel';
import { StatusBar } from './components/StatusBar';
import { WelcomeScreen } from './components/WelcomeScreen';
import { PageOrganizerModal } from './components/PageOrganizerModal';
import { SignatureModal } from './components/modals/SignatureModal';
import {
  CompressModal,
  CropModal,
  HeaderFooterModal,
  PasswordPromptModal,
  PropertiesModal,
  SecurityModal,
  SplitModal,
  WatermarkModal,
} from './components/modals/ToolModals';
import {
  ConvertModal,
  OcrModal,
  type ConvertPreset,
} from './components/modals/ConvertAndOcrModals';

const RECENT_KEY = 'novapdf_recent_files_v1';
const THEME_KEY = 'novapdf_theme_v1';

export const App: React.FC = () => {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [tabs, setTabs] = useState<PdfTabDocument[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [activeRibbon, setActiveRibbon] = useState<RibbonTabId>('home');
  const [sidebarTab, setSidebarTab] = useState<SidebarTabId | null>('thumbnails');
  const [activeTool, setActiveTool] = useState<ToolMode>('select');
  const [activeStamp, setActiveStamp] = useState<StampPreset>('APPROVED');
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);
  const [pendingSignature, setPendingSignature] = useState<string | null>(null);
  const [pendingImage, setPendingImage] = useState<string | null>(null);

  // Proxies keyed by tabId
  const [proxies, setProxies] = useState<Record<string, PDFDocumentProxy>>({});
  const proxiesRef = useRef<Record<string, PDFDocumentProxy>>({});

  // Search state
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [searching, setSearching] = useState(false);
  const [scrollSignal, setScrollSignal] = useState<{ page: number; seq: number } | null>(null);

  // Modals
  const [organizerOpen, setOrganizerOpen] = useState(false);
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [watermarkOpen, setWatermarkOpen] = useState(false);
  const [headerFooterOpen, setHeaderFooterOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [compressOpen, setCompressOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const [ocrOpen, setOcrOpen] = useState(false);
  const [convertPreset, setConvertPreset] = useState<ConvertPreset | null>(null);

  // Password prompt queue
  const [pwPrompt, setPwPrompt] = useState<{
    name: string;
    filePath: string | null;
    bytes: Uint8Array;
    incorrect?: boolean;
  } | null>(null);

  // Recent files & Toasts
  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const activeDoc = tabs.find((t) => t.id === activeTabId) || null;
  const activeProxy = activeDoc ? proxies[activeDoc.id] || null : null;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const notify = useCallback(
    (type: ToastMessage['type'], title: string, detail?: string) => {
      const id = createId('toast');
      setToasts((prev) => [...prev, { id, type, title, detail }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const pushRecent = useCallback((name: string, filePath: string | null, pageCount: number) => {
    setRecentFiles((prev) => {
      const filtered = prev.filter((r) => !(r.name === name && r.path === filePath));
      const next: RecentFileEntry[] = [
        { name, path: filePath, openedAt: new Date().toISOString(), pageCount },
        ...filtered,
      ].slice(0, 12);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const openPdfBytesAsTab = useCallback(
    async (
      bytes: Uint8Array,
      title: string,
      filePath: string | null = null,
      password?: string
    ): Promise<boolean> => {
      try {
        const proxy = await loadPdfProxy(bytes, password);
        const { metadata, outline } = await extractMetadataAndOutline(
          proxy,
          bytes.byteLength,
          Boolean(password)
        );
        const id = createId('tab');
        const newTab: PdfTabDocument = {
          id,
          title,
          filePath,
          bytes,
          password,
          pageCount: proxy.numPages,
          currentPage: 1,
          zoom: 1.05,
          viewMode: 'continuous',
          annotations: [],
          undoStack: [],
          redoStack: [],
          formValues: {},
          dirty: false,
          metadata,
          outline,
          version: 1,
        };
        proxiesRef.current[id] = proxy;
        setProxies((prev) => ({ ...prev, [id]: proxy }));
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(id);
        setSelectedAnnId(null);
        setActiveTool('select');
        pushRecent(title, filePath, proxy.numPages);
        return true;
      } catch (err) {
        if (err instanceof PasswordRequiredError) {
          setPwPrompt({ name: title, filePath, bytes, incorrect: err.incorrect });
        } else {
          notify('error', 'Failed to open document', (err as Error)?.message || String(err));
        }
        return false;
      }
    },
    [notify, pushRecent]
  );

  // Replace bytes inside active tab (after structural PDF edit, watermark, rotate, etc.)
  const replaceTabBytes = useCallback(
    async (
      tabId: string,
      nextBytes: Uint8Array,
      options?: { clearAnnotations?: boolean; password?: string; dirty?: boolean; isEncrypted?: boolean }
    ) => {
      const targetTab = tabs.find((t) => t.id === tabId);
      const pw = options?.password !== undefined ? options.password : targetTab?.password;
      const newProxy = await loadPdfProxy(nextBytes, pw);
      const { metadata, outline } = await extractMetadataAndOutline(
        newProxy,
        nextBytes.byteLength,
        options?.isEncrypted ?? Boolean(pw)
      );
      const oldProxy = proxiesRef.current[tabId];
      proxiesRef.current[tabId] = newProxy;
      setProxies((prev) => ({ ...prev, [tabId]: newProxy }));
      setTimeout(() => {
        oldProxy?.destroy().catch(() => {});
      }, 400);

      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== tabId) return t;
          return {
            ...t,
            bytes: nextBytes,
            password: pw,
            pageCount: newProxy.numPages,
            currentPage: Math.min(t.currentPage, newProxy.numPages),
            annotations: options?.clearAnnotations ? [] : t.annotations,
            undoStack: options?.clearAnnotations ? [] : t.undoStack,
            redoStack: options?.clearAnnotations ? [] : t.redoStack,
            dirty: options?.dirty !== undefined ? options.dirty : true,
            metadata,
            outline,
            version: t.version + 1,
          };
        })
      );
      if (options?.clearAnnotations) {
        setSelectedAnnId(null);
      }
    },
    [tabs]
  );

  const updateActiveTab = useCallback(
    (updater: (doc: PdfTabDocument) => PdfTabDocument) => {
      if (!activeTabId) return;
      setTabs((prev) => prev.map((t) => (t.id === activeTabId ? updater(t) : t)));
    },
    [activeTabId]
  );

  // Listen to Windows OS double-click open-file events in Electron
  useEffect(() => {
    if (!window.electronAPI?.onOpenExternalFile) return;
    return window.electronAPI.onOpenExternalFile((file) => {
      const bytes = file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes);
      openPdfBytesAsTab(bytes, file.name, file.filePath);
    });
  }, [openPdfBytesAsTab]);

  // Compile active doc with all pending annotations/forms into final bytes
  const compileDocumentBytes = useCallback(
    async (doc: PdfTabDocument, flattenForms = false): Promise<Uint8Array> => {
      if (
        doc.annotations.length === 0 &&
        Object.keys(doc.formValues).length === 0 &&
        !flattenForms
      ) {
        return doc.bytes;
      }
      return commitAnnotationsAndForms(doc.bytes, doc.annotations, doc.formValues, {
        password: doc.password,
        flattenForms,
      });
    },
    []
  );

  const handleOpenFiles = useCallback(async () => {
    const picked = await pickFiles({
      title: 'Open PDF, Word, Excel, or Image',
      multiSelections: true,
      filters: [
        {
          name: 'Supported Documents',
          extensions: ['pdf', 'docx', 'xlsx', 'xls', 'csv', 'png', 'jpg', 'jpeg', 'webp', 'txt', 'html'],
        },
        { name: 'PDF Documents', extensions: ['pdf'] },
      ],
    });
    for (const f of picked) {
      try {
        if (f.name.toLowerCase().endsWith('.pdf')) {
          await openPdfBytesAsTab(f.bytes, f.name, f.filePath);
        } else {
          notify('info', `Converting ${f.name} to PDF...`);
          const pdfBytes = await convertAnyToPdf({ name: f.name, bytes: f.bytes });
          const outName = f.name.replace(/\.[^.]+$/, '') + '.pdf';
          await openPdfBytesAsTab(pdfBytes, outName, null);
          notify('success', `Converted ${f.name} to PDF`);
        }
      } catch (err) {
        notify('error', `Could not open ${f.name}`, (err as Error)?.message);
      }
    }
  }, [notify, openPdfBytesAsTab]);

  const handleDropNativeFiles = useCallback(
    async (files: File[]) => {
      for (const file of files) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        try {
          if (file.name.toLowerCase().endsWith('.pdf')) {
            await openPdfBytesAsTab(bytes, file.name, null);
          } else {
            notify('info', `Converting ${file.name} to PDF...`);
            const pdfBytes = await convertAnyToPdf({ name: file.name, bytes });
            await openPdfBytesAsTab(pdfBytes, file.name.replace(/\.[^.]+$/, '') + '.pdf', null);
          }
        } catch (err) {
          notify('error', `Failed to load ${file.name}`, (err as Error)?.message);
        }
      }
    },
    [notify, openPdfBytesAsTab]
  );

  const handleNewBlank = useCallback(async () => {
    const bytes = await createBlankPdf();
    await openPdfBytesAsTab(bytes, `Untitled_${tabs.length + 1}.pdf`, null);
  }, [openPdfBytesAsTab, tabs.length]);

  const handleLoadSample = useCallback(async () => {
    const bytes = await generateSamplePdf();
    const ok = await openPdfBytesAsTab(bytes, 'NovaPDF_Sample_Report.pdf', null);
    if (ok) {
      notify(
        'success',
        'Interactive Sample PDF opened',
        'Try Edit Text, Redact, Forms (Page 3), and Convert to Excel (Page 2)!'
      );
    }
  }, [notify, openPdfBytesAsTab]);

  const handleSaveAs = useCallback(async () => {
    if (!activeDoc) return;
    try {
      const compiled = await compileDocumentBytes(activeDoc);
      const res = await saveBytesAs({
        defaultName: activeDoc.title.endsWith('.pdf') ? activeDoc.title : `${activeDoc.title}.pdf`,
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
        bytes: compiled,
        mimeType: 'application/pdf',
      });
      if (!res.canceled) {
        const nextName = res.filePath ? res.filePath.split(/[\\/]/).pop() || activeDoc.title : activeDoc.title;
        await replaceTabBytes(activeDoc.id, compiled, { clearAnnotations: true, dirty: false });
        setTabs((prev) =>
          prev.map((t) =>
            t.id === activeDoc.id
              ? { ...t, title: nextName, filePath: res.filePath || t.filePath, dirty: false }
              : t
          )
        );
        notify('success', 'PDF Saved', nextName);
      }
    } catch (err) {
      notify('error', 'Save failed', (err as Error)?.message);
    }
  }, [activeDoc, compileDocumentBytes, notify, replaceTabBytes]);

  const handleSave = useCallback(async () => {
    if (!activeDoc) return;
    if (activeDoc.filePath && window.electronAPI) {
      try {
        const compiled = await compileDocumentBytes(activeDoc);
        const ok = await saveBytesToPath(activeDoc.filePath, compiled);
        if (ok) {
          await replaceTabBytes(activeDoc.id, compiled, { clearAnnotations: true, dirty: false });
          notify('success', 'Saved changes', activeDoc.title);
          return;
        }
      } catch (err) {
        notify('error', 'Save failed', (err as Error)?.message);
        return;
      }
    }
    await handleSaveAs();
  }, [activeDoc, compileDocumentBytes, handleSaveAs, notify, replaceTabBytes]);

  const handlePrint = useCallback(async () => {
    if (!activeDoc) return;
    try {
      const compiled = await compileDocumentBytes(activeDoc);
      await printPdfBytes(compiled);
    } catch (err) {
      notify('error', 'Print failed', (err as Error)?.message);
    }
  }, [activeDoc, compileDocumentBytes, notify]);

  const handleCloseTab = useCallback(
    (id: string) => {
      proxiesRef.current[id]?.destroy().catch(() => {});
      delete proxiesRef.current[id];
      setProxies((prev) => {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
      setTabs((prev) => {
        const next = prev.filter((t) => t.id !== id);
        if (activeTabId === id) {
          setActiveTabId(next.length > 0 ? next[next.length - 1].id : null);
        }
        return next;
      });
      setSelectedAnnId(null);
    },
    [activeTabId]
  );

  // Annotation mutations with Undo/Redo
  const handleAddAnnotation = useCallback(
    (ann: PdfAnnotation) => {
      updateActiveTab((doc) => ({
        ...doc,
        undoStack: [...doc.undoStack.slice(-29), doc.annotations],
        redoStack: [],
        annotations: [...doc.annotations, ann],
        dirty: true,
      }));
    },
    [updateActiveTab]
  );

  const handleUpdateAnnotation = useCallback(
    (id: string, patch: Partial<PdfAnnotation>) => {
      updateActiveTab((doc) => ({
        ...doc,
        annotations: doc.annotations.map((a) => (a.id === id ? { ...a, ...patch } : a)),
        dirty: true,
      }));
    },
    [updateActiveTab]
  );

  const handleDeleteAnnotation = useCallback(
    (id: string) => {
      updateActiveTab((doc) => ({
        ...doc,
        undoStack: [...doc.undoStack.slice(-29), doc.annotations],
        redoStack: [],
        annotations: doc.annotations.filter((a) => a.id !== id),
        dirty: true,
      }));
      if (selectedAnnId === id) setSelectedAnnId(null);
    },
    [selectedAnnId, updateActiveTab]
  );

  const handleUndo = useCallback(() => {
    updateActiveTab((doc) => {
      if (doc.undoStack.length === 0) return doc;
      const previous = doc.undoStack[doc.undoStack.length - 1];
      return {
        ...doc,
        annotations: previous,
        undoStack: doc.undoStack.slice(0, -1),
        redoStack: [...doc.redoStack, doc.annotations],
      };
    });
  }, [updateActiveTab]);

  const handleRedo = useCallback(() => {
    updateActiveTab((doc) => {
      if (doc.redoStack.length === 0) return doc;
      const next = doc.redoStack[doc.redoStack.length - 1];
      return {
        ...doc,
        annotations: next,
        redoStack: doc.redoStack.slice(0, -1),
        undoStack: [...doc.undoStack, doc.annotations],
      };
    });
  }, [updateActiveTab]);

  // Search execution
  useEffect(() => {
    if (!findOpen || !activeProxy || !findQuery.trim()) {
      setSearchMatches([]);
      setActiveMatchIdx(0);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const matches = await searchDocumentText(activeProxy, findQuery);
        if (!cancelled) {
          setSearchMatches(matches);
          setActiveMatchIdx(0);
          if (matches.length > 0) {
            const p = matches[0].pageIndex + 1;
            setScrollSignal({ page: p, seq: Date.now() });
            updateActiveTab((d) => ({ ...d, currentPage: p }));
          }
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [findOpen, findQuery, activeProxy, updateActiveTab]);

  const jumpToPage = useCallback(
    (page: number) => {
      if (!activeDoc) return;
      const clamped = Math.max(1, Math.min(activeDoc.pageCount, page));
      updateActiveTab((d) => ({ ...d, currentPage: clamped }));
      setScrollSignal({ page: clamped, seq: Date.now() });
    },
    [activeDoc, updateActiveTab]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        handleOpenFiles();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveAs();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        handlePrint();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        if (activeDoc) {
          e.preventDefault();
          setFindOpen(true);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !inInput) {
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !inInput) {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        if (activeDoc) {
          e.preventDefault();
          updateActiveTab((d) => ({ ...d, zoom: Math.min(3, +(d.zoom + 0.15).toFixed(2)) }));
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        if (activeDoc) {
          e.preventDefault();
          updateActiveTab((d) => ({ ...d, zoom: Math.max(0.25, +(d.zoom - 0.15).toFixed(2)) }));
        }
      } else if (e.key === 'Escape') {
        setActiveTool('select');
        setPendingImage(null);
        setPendingSignature(null);
        setSelectedAnnId(null);
        setFindOpen(false);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedAnnId && !inInput) {
        e.preventDefault();
        handleDeleteAnnotation(selectedAnnId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeDoc,
    handleDeleteAnnotation,
    handleOpenFiles,
    handlePrint,
    handleRedo,
    handleSave,
    handleSaveAs,
    handleUndo,
    selectedAnnId,
    updateActiveTab,
  ]);

  // Page Organize Actions
  const handleMergePdfs = async () => {
    const picked = await pickFiles({
      title: 'Select 2 or more PDF files to combine',
      multiSelections: true,
      filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
    });
    if (picked.length === 0) return;
    const list: Uint8Array[] = [];
    if (activeDoc && picked.length === 1) {
      list.push(await compileDocumentBytes(activeDoc), picked[0].bytes);
    } else {
      picked.forEach((p) => list.push(p.bytes));
    }
    try {
      const merged = await mergePdfs(list);
      await openPdfBytesAsTab(merged, `Combined_${list.length}_PDFs.pdf`, null);
      notify('success', 'PDFs combined successfully');
    } catch (err) {
      notify('error', 'Merge failed', (err as Error)?.message);
    }
  };

  const handleInsertImage = async () => {
    const picked = await pickFiles({
      title: 'Choose Image to Insert',
      multiSelections: false,
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    if (!picked[0]) return;
    const blob = new Blob([picked[0].bytes.buffer as ArrayBuffer]);
    const reader = new FileReader();
    reader.onload = () => {
      setPendingImage(String(reader.result));
      setActiveTool('image');
      notify('info', 'Click anywhere on the page to place the image');
    };
    reader.readAsDataURL(blob);
  };

  const handleRotatePages = async (indices: number[], delta: 90 | -90) => {
    if (!activeDoc) return;
    const base = await compileDocumentBytes(activeDoc);
    const updated = await rotatePages(base, indices, delta, activeDoc.password);
    await replaceTabBytes(activeDoc.id, updated, { clearAnnotations: true });
    notify('success', `Rotated ${indices.length} page(s)`);
  };

  const handleDeletePages = async (indices: number[]) => {
    if (!activeDoc) return;
    if (indices.length >= activeDoc.pageCount) {
      notify('warning', 'Cannot delete all pages of a document');
      return;
    }
    const base = await compileDocumentBytes(activeDoc);
    const updated = await deletePages(base, indices, activeDoc.password);
    await replaceTabBytes(activeDoc.id, updated, { clearAnnotations: true });
    notify('success', `Deleted ${indices.length} page(s)`);
  };

  const handleReorderSingle = async (fromIdx: number, toIdx: number) => {
    if (!activeDoc) return;
    const order = Array.from({ length: activeDoc.pageCount }, (_, i) => i);
    const [moved] = order.splice(fromIdx, 1);
    order.splice(toIdx, 0, moved);
    const base = await compileDocumentBytes(activeDoc);
    const updated = await reorderPages(base, order, activeDoc.password);
    await replaceTabBytes(activeDoc.id, updated, { clearAnnotations: true });
    notify('success', `Moved page ${fromIdx + 1} to position ${toIdx + 1}`);
  };

  const selectedAnn = activeDoc?.annotations.find((a) => a.id === selectedAnnId) || null;

  return (
    <div
      className="app-shell"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          handleDropNativeFiles(Array.from(e.dataTransfer.files));
        }
      }}
    >
      <TitleBar
        tabs={tabs}
        activeTabId={activeTabId}
        onSelectTab={(id) => {
          setActiveTabId(id);
          setSelectedAnnId(null);
        }}
        onCloseTab={handleCloseTab}
        onOpenFile={handleOpenFiles}
        onSave={handleSave}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onPrint={handlePrint}
        onNewBlank={handleNewBlank}
        canUndo={Boolean(activeDoc && activeDoc.undoStack.length > 0)}
        canRedo={Boolean(activeDoc && activeDoc.redoStack.length > 0)}
        hasActiveDoc={Boolean(activeDoc)}
      />

      <RibbonToolbar
        activeRibbon={activeRibbon}
        onSelectRibbon={setActiveRibbon}
        activeTool={activeTool}
        onSelectTool={(tool) => {
          setActiveTool(tool);
          if (tool !== 'select') setSelectedAnnId(null);
        }}
        hasDoc={Boolean(activeDoc)}
        activeStamp={activeStamp}
        onSelectStamp={setActiveStamp}
        onOpenFile={handleOpenFiles}
        onNewBlank={handleNewBlank}
        onLoadSample={handleLoadSample}
        onSave={handleSave}
        onSaveAs={handleSaveAs}
        onPrint={handlePrint}
        onToggleFind={() => setFindOpen((v) => !v)}
        onRotatePage={(delta) => activeDoc && handleRotatePages([activeDoc.currentPage - 1], delta)}
        onDeletePage={() => activeDoc && handleDeletePages([activeDoc.currentPage - 1])}
        onInsertBlankPage={async () => {
          if (!activeDoc) return;
          const base = await compileDocumentBytes(activeDoc);
          const updated = await insertBlankPage(base, activeDoc.currentPage, 'Match', activeDoc.password);
          await replaceTabBytes(activeDoc.id, updated, { clearAnnotations: true });
          notify('success', 'Inserted blank page');
        }}
        onInsertFromFile={async () => {
          if (!activeDoc) return;
          const picked = await pickFiles({
            title: 'Select PDF to Insert',
            filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
          });
          if (!picked[0]) return;
          const base = await compileDocumentBytes(activeDoc);
          const updated = await insertPdfPages(base, picked[0].bytes, activeDoc.currentPage, activeDoc.password);
          await replaceTabBytes(activeDoc.id, updated, { clearAnnotations: true });
          notify('success', `Inserted pages from ${picked[0].name}`);
        }}
        onMergePdfs={handleMergePdfs}
        onOpenOrganizer={() => setOrganizerOpen(true)}
        onOpenSplit={() => setSplitOpen(true)}
        onOpenCrop={() => setCropOpen(true)}
        onOpenSignature={() => setSignatureOpen(true)}
        onInsertImage={handleInsertImage}
        onOpenWatermark={() => setWatermarkOpen(true)}
        onOpenHeaderFooter={() => setHeaderFooterOpen(true)}
        onOpenSecurity={() => setSecurityOpen(true)}
        onRemovePassword={async () => {
          if (!activeDoc) return;
          try {
            const base = await compileDocumentBytes(activeDoc);
            const unlocked = await removePdfEncryption(base, activeDoc.password);
            await replaceTabBytes(activeDoc.id, unlocked, {
              clearAnnotations: true,
              password: undefined,
              isEncrypted: false,
            });
            notify('success', 'Encryption removed', 'Save the PDF to keep the unlocked version.');
          } catch (err) {
            notify('error', 'Unlock failed', (err as Error)?.message);
          }
        }}
        onOpenCompress={() => setCompressOpen(true)}
        onOpenOcr={() => setOcrOpen(true)}
        onOpenConvert={(preset) => setConvertPreset(preset)}
        onFlattenForms={async () => {
          if (!activeDoc) return;
          try {
            const flattened = await compileDocumentBytes(activeDoc, true);
            await replaceTabBytes(activeDoc.id, flattened, { clearAnnotations: true });
            notify('success', 'PDF Flattened', 'All form fields and annotations are now permanently merged.');
          } catch (err) {
            notify('error', 'Flatten failed', (err as Error)?.message);
          }
        }}
        onSanitizeMetadata={async () => {
          if (!activeDoc) return;
          const base = await compileDocumentBytes(activeDoc);
          const cleaned = await sanitizePdfMetadata(base, activeDoc.password);
          await replaceTabBytes(activeDoc.id, cleaned, { clearAnnotations: true });
          notify('success', 'Document metadata sanitized');
        }}
        onOpenProperties={() => setPropertiesOpen(true)}
      />

      {/* Main Workspace */}
      <div className="workspace-body">
        {activeDoc && activeProxy ? (
          <>
            <LeftSidebar
              proxy={activeProxy}
              docVersion={activeDoc.version}
              pageCount={activeDoc.pageCount}
              currentPage={activeDoc.currentPage}
              outline={activeDoc.outline}
              annotations={activeDoc.annotations}
              metadata={activeDoc.metadata}
              activeTab={sidebarTab}
              onSelectTab={setSidebarTab}
              onJumpToPage={jumpToPage}
              onReorderPages={handleReorderSingle}
              onRotateSinglePage={(idx) => handleRotatePages([idx], 90)}
              onDeleteSinglePage={(idx) => handleDeletePages([idx])}
              onSelectAnnotation={(ann) => {
                jumpToPage(ann.pageIndex + 1);
                setSelectedAnnId(ann.id);
              }}
              onDeleteAnnotation={handleDeleteAnnotation}
              onOpenPropertiesModal={() => setPropertiesOpen(true)}
            />

            <PdfViewport
              proxy={activeProxy}
              docVersion={activeDoc.version}
              pageCount={activeDoc.pageCount}
              currentPage={activeDoc.currentPage}
              zoom={activeDoc.zoom}
              viewMode={activeDoc.viewMode}
              activeTool={activeTool}
              activeStamp={activeStamp}
              pendingImageDataUrl={pendingImage}
              pendingSignatureDataUrl={pendingSignature}
              annotations={activeDoc.annotations}
              selectedAnnotationId={selectedAnnId}
              formValues={activeDoc.formValues}
              findOpen={findOpen}
              findQuery={findQuery}
              searchMatches={searchMatches}
              activeMatchIndex={activeMatchIdx}
              searching={searching}
              onFindQueryChange={setFindQuery}
              onFindPrev={() => {
                if (searchMatches.length === 0) return;
                const next = (activeMatchIdx - 1 + searchMatches.length) % searchMatches.length;
                setActiveMatchIdx(next);
                jumpToPage(searchMatches[next].pageIndex + 1);
              }}
              onFindNext={() => {
                if (searchMatches.length === 0) return;
                const next = (activeMatchIdx + 1) % searchMatches.length;
                setActiveMatchIdx(next);
                jumpToPage(searchMatches[next].pageIndex + 1);
              }}
              onFindClose={() => setFindOpen(false)}
              onVisiblePageChange={(p) => updateActiveTab((d) => ({ ...d, currentPage: p }))}
              onSelectAnnotation={setSelectedAnnId}
              onAddAnnotation={handleAddAnnotation}
              onUpdateAnnotation={handleUpdateAnnotation}
              onFormValueChange={(name, val) =>
                updateActiveTab((d) => ({
                  ...d,
                  formValues: { ...d.formValues, [name]: val },
                  dirty: true,
                }))
              }
              onConsumePendingAsset={() => {
                setPendingImage(null);
                setPendingSignature(null);
                setActiveTool('select');
              }}
              onCancelTool={() => {
                setActiveTool('select');
                setPendingImage(null);
                setPendingSignature(null);
              }}
              scrollToPageSignal={scrollSignal}
            />

            {selectedAnn && (
              <PropertiesPanel
                annotation={selectedAnn}
                onUpdate={(patch) => handleUpdateAnnotation(selectedAnn.id, patch)}
                onDelete={() => handleDeleteAnnotation(selectedAnn.id)}
                onDuplicate={() => {
                  const dup: PdfAnnotation = {
                    ...selectedAnn,
                    id: createId(selectedAnn.type),
                    x: Math.min(0.9, selectedAnn.x + 0.025),
                    y: Math.min(0.9, selectedAnn.y + 0.025),
                  };
                  handleAddAnnotation(dup);
                  setSelectedAnnId(dup.id);
                }}
                onClose={() => setSelectedAnnId(null)}
              />
            )}
          </>
        ) : (
          <WelcomeScreen
            recentFiles={recentFiles}
            onOpenFile={handleOpenFiles}
            onNewBlank={handleNewBlank}
            onLoadSample={handleLoadSample}
            onMergePdfs={handleMergePdfs}
            onImagesToPdf={() => setConvertPreset('from-images')}
            onOfficeToPdf={() => setConvertPreset('from-files')}
            onOpenRecent={async (entry) => {
              if (entry.path) {
                const file = await readFileByPath(entry.path);
                if (file) {
                  await openPdfBytesAsTab(file.bytes, file.name, file.filePath);
                  return;
                }
              }
              handleOpenFiles();
            }}
            onDropFiles={handleDropNativeFiles}
          />
        )}
      </div>

      <StatusBar
        hasDoc={Boolean(activeDoc)}
        currentPage={activeDoc?.currentPage || 1}
        pageCount={activeDoc?.pageCount || 0}
        zoom={activeDoc?.zoom || 1}
        viewMode={activeDoc?.viewMode || 'continuous'}
        activeTool={activeTool}
        theme={theme}
        fileSizeText={activeDoc ? formatBytes(activeDoc.bytes.byteLength) : ''}
        onJumpToPage={jumpToPage}
        onZoomChange={(z) => updateActiveTab((d) => ({ ...d, zoom: z }))}
        onFitWidth={() => updateActiveTab((d) => ({ ...d, zoom: 1.25 }))}
        onViewModeChange={(vm) => updateActiveTab((d) => ({ ...d, viewMode: vm }))}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
      />

      {/* Modals */}
      {organizerOpen && activeDoc && activeProxy && (
        <PageOrganizerModal
          proxy={activeProxy}
          pageCount={activeDoc.pageCount}
          onClose={() => setOrganizerOpen(false)}
          onApplyReorder={async (order) => {
            const base = await compileDocumentBytes(activeDoc);
            const updated = await reorderPages(base, order, activeDoc.password);
            await replaceTabBytes(activeDoc.id, updated, { clearAnnotations: true });
            notify('success', 'Pages reordered');
          }}
          onRotatePages={handleRotatePages}
          onDeletePages={handleDeletePages}
          onExtractPages={async (indices) => {
            const base = await compileDocumentBytes(activeDoc);
            const extracted = await extractPages(base, indices, activeDoc.password);
            await openPdfBytesAsTab(extracted, `Extracted_${activeDoc.title}`, null);
            notify('success', `Extracted ${indices.length} page(s) to new tab`);
          }}
          onInsertBlankAt={async (idx) => {
            const base = await compileDocumentBytes(activeDoc);
            const updated = await insertBlankPage(base, idx, 'Match', activeDoc.password);
            await replaceTabBytes(activeDoc.id, updated, { clearAnnotations: true });
          }}
        />
      )}

      {signatureOpen && (
        <SignatureModal
          onClose={() => setSignatureOpen(false)}
          onSelectSignature={(dataUrl) => {
            setPendingSignature(dataUrl);
            setActiveTool('signature');
            setSignatureOpen(false);
            notify('info', 'Click on the PDF page to place your signature');
          }}
        />
      )}

      {watermarkOpen && activeDoc && (
        <WatermarkModal
          onClose={() => setWatermarkOpen(false)}
          onApply={async (opts) => {
            const base = await compileDocumentBytes(activeDoc);
            const updated = await applyWatermark(base, opts, activeDoc.password);
            await replaceTabBytes(activeDoc.id, updated, { clearAnnotations: true });
            notify('success', 'Watermark applied');
          }}
        />
      )}

      {headerFooterOpen && activeDoc && (
        <HeaderFooterModal
          onClose={() => setHeaderFooterOpen(false)}
          onApply={async (opts) => {
            const base = await compileDocumentBytes(activeDoc);
            const updated = await applyHeaderFooter(base, opts, activeDoc.title, activeDoc.password);
            await replaceTabBytes(activeDoc.id, updated, { clearAnnotations: true });
            notify('success', 'Header, Footer & Page/Bates numbers applied');
          }}
        />
      )}

      {securityOpen && activeDoc && (
        <SecurityModal
          onClose={() => setSecurityOpen(false)}
          onApply={async (secOpts) => {
            const base = await compileDocumentBytes(activeDoc);
            const encrypted = await encryptPdf(base, secOpts, activeDoc.password);
            await replaceTabBytes(activeDoc.id, encrypted, {
              clearAnnotations: true,
              password: secOpts.userPassword || secOpts.ownerPassword,
              isEncrypted: true,
            });
            notify('success', 'AES-256 Encryption Applied', 'Click Save to write the protected PDF to disk.');
          }}
        />
      )}

      {compressOpen && activeDoc && (
        <CompressModal
          currentSize={activeDoc.bytes.byteLength}
          onClose={() => setCompressOpen(false)}
          onCompress={async (opts, onProgress) => {
            const base = await compileDocumentBytes(activeDoc);
            const optimized = await compressPdf(base, opts, activeDoc.password, onProgress);
            await replaceTabBytes(activeDoc.id, optimized, { clearAnnotations: true });
            notify('success', 'PDF Optimized', `New size: ${formatBytes(optimized.byteLength)}`);
            return { newSize: optimized.byteLength };
          }}
        />
      )}

      {splitOpen && activeDoc && (
        <SplitModal
          pageCount={activeDoc.pageCount}
          onClose={() => setSplitOpen(false)}
          onSplit={async (mode, value) => {
            const base = await compileDocumentBytes(activeDoc);
            const stem = activeDoc.title.replace(/\.pdf$/i, '');
            if (mode === 'extract') {
              const indices = parsePageRange(value, activeDoc.pageCount);
              const extracted = await extractPages(base, indices, activeDoc.password);
              await openPdfBytesAsTab(extracted, `${stem}_extracted.pdf`, null);
              notify('success', `Extracted ${indices.length} page(s) to new tab`);
              return;
            }
            const parts =
              mode === 'every'
                ? await splitPdfEveryNPages(base, Number(value) || 1, stem, activeDoc.password)
                : await splitPdfByRanges(
                    base,
                    value.split(';').map((s) => s.trim()).filter(Boolean),
                    stem,
                    activeDoc.password
                  );
            const res = await saveMultipleFiles(
              parts.map((p) => ({ ...p, mimeType: 'application/pdf' }))
            );
            if (!res.canceled) {
              notify('success', `Split into ${parts.length} PDF files`);
            }
          }}
        />
      )}

      {cropOpen && activeDoc && (
        <CropModal
          onClose={() => setCropOpen(false)}
          onApply={async (margins, range) => {
            const base = await compileDocumentBytes(activeDoc);
            const cropped = await cropPages(base, margins, range, activeDoc.password);
            await replaceTabBytes(activeDoc.id, cropped, { clearAnnotations: true });
            notify('success', 'Page margins cropped');
          }}
        />
      )}

      {propertiesOpen && activeDoc && (
        <PropertiesModal
          metadata={activeDoc.metadata}
          onClose={() => setPropertiesOpen(false)}
          onSave={async (meta) => {
            const base = await compileDocumentBytes(activeDoc);
            const updated = await updatePdfMetadata(base, meta, activeDoc.password);
            await replaceTabBytes(activeDoc.id, updated, { clearAnnotations: true });
            notify('success', 'Document properties updated');
          }}
        />
      )}

      {convertPreset && (
        <ConvertModal
          initialPreset={convertPreset}
          hasDoc={Boolean(activeDoc)}
          onClose={() => setConvertPreset(null)}
          onRunExport={async ({ target, pageRange, docxMode, ocrLanguage, imageFormat, dpi, onProgress }) => {
            if (!activeDoc) return;
            const base = await compileDocumentBytes(activeDoc);
            const stem = activeDoc.title.replace(/\.pdf$/i, '');

            if (target === 'docx') {
              const docxBytes = await convertPdfToDocx(base, {
                pageRange,
                mode: docxMode,
                ocrLanguage,
                password: activeDoc.password,
                onProgress,
              });
              const res = await saveBytesAs({
                defaultName: `${stem}.docx`,
                filters: [{ name: 'Word Document', extensions: ['docx'] }],
                bytes: docxBytes,
                mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              });
              if (!res.canceled) {
                notify('success', 'Exported to Word (.docx)', `${stem}.docx (${formatBytes(docxBytes.byteLength)})`);
              }
            } else if (target === 'xlsx') {
              const xlsxBytes = await convertPdfToXlsx(base, pageRange, activeDoc.password);
              const res = await saveBytesAs({
                defaultName: `${stem}.xlsx`,
                filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
                bytes: xlsxBytes,
                mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              });
              if (!res.canceled) {
                notify('success', 'Exported to Excel (.xlsx)');
              }
            } else if (target === 'text') {
              const txt = await convertPdfToText(base, pageRange, activeDoc.password);
              const res = await saveBytesAs({
                defaultName: `${stem}.txt`,
                filters: [{ name: 'Text File', extensions: ['txt'] }],
                bytes: new TextEncoder().encode(txt),
                mimeType: 'text/plain;charset=utf-8',
              });
              if (!res.canceled) {
                notify('success', 'Exported to Plain Text (.txt)');
              }
            } else if (target === 'images') {
              const imgs = await convertPdfToImages(base, {
                format: imageFormat,
                dpi,
                pageRange,
                baseName: stem,
                password: activeDoc.password,
                onProgress,
              });
              const res = await saveMultipleFiles(imgs);
              if (!res.canceled) {
                notify('success', `Exported ${imgs.length} ${imageFormat.toUpperCase()} image(s)`);
              }
            }
          }}
          onImportToPdf={async (kind) => {
            const picked = await pickFiles({
              title: kind === 'images' ? 'Select Images to Convert' : 'Select Office/HTML/Text File',
              multiSelections: kind === 'images',
              filters:
                kind === 'images'
                  ? [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
                  : [{ name: 'Office & Text', extensions: ['docx', 'xlsx', 'xls', 'csv', 'html', 'txt', 'md'] }],
            });
            if (picked.length === 0) return;
            if (kind === 'images') {
              const pdfBytes = await convertImagesToPdf(picked);
              await openPdfBytesAsTab(pdfBytes, `Images_${picked.length}_Pages.pdf`, null);
              notify('success', `Created PDF from ${picked.length} image(s)`);
            } else {
              const pdfBytes = await convertAnyToPdf(picked[0]);
              await openPdfBytesAsTab(
                pdfBytes,
                picked[0].name.replace(/\.[^.]+$/, '') + '.pdf',
                null
              );
              notify('success', `Converted ${picked[0].name} to PDF`);
            }
          }}
        />
      )}

      {ocrOpen && activeDoc && (
        <OcrModal
          onClose={() => setOcrOpen(false)}
          onRunOcr={async ({ language, pageRange, makeSearchablePdf, onProgress }) => {
            const base = await compileDocumentBytes(activeDoc);
            const res = await runPdfOcr(base, {
              language,
              pageRange,
              makeSearchablePdf,
              password: activeDoc.password,
              onProgress,
            });
            let opened = false;
            if (res.searchablePdfBytes) {
              await openPdfBytesAsTab(
                res.searchablePdfBytes,
                `${activeDoc.title.replace(/\.pdf$/i, '')}_OCR_Searchable.pdf`,
                null
              );
              opened = true;
              notify('success', 'OCR Complete', 'Searchable PDF opened in a new tab.');
            } else {
              notify('success', 'OCR Complete', `Recognized ${res.pages.length} page(s).`);
            }
            return { fullText: res.fullText, openedSearchableTab: opened };
          }}
          onDownloadText={(text) => {
            saveBytesAs({
              defaultName: `${activeDoc.title.replace(/\.pdf$/i, '')}_OCR.txt`,
              filters: [{ name: 'Text File', extensions: ['txt'] }],
              bytes: new TextEncoder().encode(text),
              mimeType: 'text/plain;charset=utf-8',
            });
          }}
        />
      )}

      {pwPrompt && (
        <PasswordPromptModal
          fileName={pwPrompt.name}
          incorrect={pwPrompt.incorrect}
          onCancel={() => setPwPrompt(null)}
          onSubmit={(password) => {
            const pending = pwPrompt;
            setPwPrompt(null);
            openPdfBytesAsTab(pending.bytes, pending.name, pending.filePath, password);
          }}
        />
      )}

      {/* Toasts */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast-item">
            {t.type === 'success' && <CheckCircle2 size={16} style={{ color: 'var(--success)', flexShrink: 0, marginTop: 1 }} />}
            {t.type === 'warning' && <AlertTriangle size={16} style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 1 }} />}
            {t.type === 'error' && <XCircle size={16} style={{ color: 'var(--danger)', flexShrink: 0, marginTop: 1 }} />}
            {t.type === 'info' && <Info size={16} style={{ color: 'var(--info)', flexShrink: 0, marginTop: 1 }} />}
            <div>
              <div style={{ fontWeight: 600, fontSize: 12.5 }}>{t.title}</div>
              {t.detail && (
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {t.detail}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
export default App;
