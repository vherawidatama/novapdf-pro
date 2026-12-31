import React from 'react';
import {
  FolderOpen,
  Save,
  Undo2,
  Redo2,
  Printer,
  Plus,
  X,
  Minus,
  Square,
  FileText,
} from 'lucide-react';
import type { PdfTabDocument } from '../types/pdf';
import { isElectronApp } from '../utils/electronBridge';

interface TitleBarProps {
  tabs: PdfTabDocument[];
  activeTabId: string | null;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onOpenFile: () => void;
  onSave: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onPrint: () => void;
  onNewBlank: () => void;
  canUndo: boolean;
  canRedo: boolean;
  hasActiveDoc: boolean;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onOpenFile,
  onSave,
  onUndo,
  onRedo,
  onPrint,
  onNewBlank,
  canUndo,
  canRedo,
  hasActiveDoc,
}) => {
  const showWinControls = isElectronApp();

  return (
    <header className="titlebar">
      <div className="titlebar-brand">
        <img src="./icon.png" alt="NovaPDF Pro" />
        <span className="titlebar-brand-name">NovaPDF</span>
        <span className="titlebar-brand-badge">PRO</span>
      </div>

      <div className="qat-group">
        <button className="icon-btn" title="Open File (Ctrl+O)" onClick={onOpenFile}>
          <FolderOpen size={15} />
        </button>
        <button
          className="icon-btn"
          title="Save (Ctrl+S)"
          onClick={onSave}
          disabled={!hasActiveDoc}
        >
          <Save size={15} />
        </button>
        <button className="icon-btn" title="Undo (Ctrl+Z)" onClick={onUndo} disabled={!canUndo}>
          <Undo2 size={15} />
        </button>
        <button className="icon-btn" title="Redo (Ctrl+Y)" onClick={onRedo} disabled={!canRedo}>
          <Redo2 size={15} />
        </button>
        <button
          className="icon-btn"
          title="Print (Ctrl+P)"
          onClick={onPrint}
          disabled={!hasActiveDoc}
        >
          <Printer size={15} />
        </button>
      </div>

      <div className="tabs-strip" role="tablist">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            role="tab"
            aria-selected={tab.id === activeTabId}
            className={`doc-tab ${tab.id === activeTabId ? 'active' : ''}`}
            onClick={() => onSelectTab(tab.id)}
            title={tab.filePath || tab.title}
          >
            <FileText size={13} style={{ flexShrink: 0, color: 'var(--accent)' }} />
            <span className="doc-tab-title">{tab.title}</span>
            {tab.dirty && <span className="doc-tab-dirty" title="Unsaved changes" />}
            <button
              className="doc-tab-close"
              title="Close tab"
              onClick={(e) => {
                e.stopPropagation();
                onCloseTab(tab.id);
              }}
            >
              <X size={12} />
            </button>
          </div>
        ))}

        <button className="new-tab-btn" title="New Blank PDF" onClick={onNewBlank}>
          <Plus size={14} />
        </button>
      </div>

      {showWinControls && (
        <div className="win-controls">
          <button
            className="win-btn"
            title="Minimize"
            onClick={() => window.electronAPI?.windowMinimize()}
          >
            <Minus size={14} />
          </button>
          <button
            className="win-btn"
            title="Maximize / Restore"
            onClick={() => window.electronAPI?.windowMaximize()}
          >
            <Square size={12} />
          </button>
          <button
            className="win-btn close"
            title="Close"
            onClick={() => window.electronAPI?.windowClose()}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </header>
  );
};
