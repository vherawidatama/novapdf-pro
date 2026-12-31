import React, { useState } from 'react';
import {
  MousePointer2,
  Hand,
  Highlighter,
  Underline,
  Strikethrough,
  PenTool,
  MessageSquarePlus,
  Square,
  Circle,
  Minus,
  ArrowUpRight,
  Type,
  FileEdit,
  ImagePlus,
  Stamp,
  Signature,
  EyeOff,
  Eraser,
  Droplets,
  Heading,
  Combine,
  Scissors,
  LayoutGrid,
  RotateCw,
  RotateCcw,
  Trash2,
  FilePlus2,
  FileOutput,
  Crop,
  FileSpreadsheet,
  FileText,
  Images,
  FileUp,
  ScanText,
  Lock,
  Unlock,
  Minimize2,
  ShieldCheck,
  CheckSquare,
  ListFilter,
  FormInput,
  Layers,
  Search,
  FolderOpen,
  Save,
  Printer,
  Info,
  Sparkles,
} from 'lucide-react';
import type { RibbonTabId, StampPreset, ToolMode } from '../types/pdf';

interface RibbonToolbarProps {
  activeRibbon: RibbonTabId;
  onSelectRibbon: (tab: RibbonTabId) => void;
  activeTool: ToolMode;
  onSelectTool: (tool: ToolMode) => void;
  hasDoc: boolean;
  activeStamp: StampPreset;
  onSelectStamp: (stamp: StampPreset) => void;
  // Actions
  onOpenFile: () => void;
  onNewBlank: () => void;
  onLoadSample: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onPrint: () => void;
  onToggleFind: () => void;
  onRotatePage: (delta: 90 | -90) => void;
  onDeletePage: () => void;
  onInsertBlankPage: () => void;
  onInsertFromFile: () => void;
  onMergePdfs: () => void;
  onOpenOrganizer: () => void;
  onOpenSplit: () => void;
  onOpenCrop: () => void;
  onOpenSignature: () => void;
  onInsertImage: () => void;
  onOpenWatermark: () => void;
  onOpenHeaderFooter: () => void;
  onOpenSecurity: () => void;
  onRemovePassword: () => void;
  onOpenCompress: () => void;
  onOpenOcr: () => void;
  onOpenConvert: (preset: 'docx' | 'xlsx' | 'images' | 'text' | 'from-files' | 'from-images') => void;
  onFlattenForms: () => void;
  onSanitizeMetadata: () => void;
  onOpenProperties: () => void;
}

const RIBBON_TABS: { id: RibbonTabId; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'convert', label: 'Convert' },
  { id: 'edit', label: 'Edit' },
  { id: 'layout', label: 'Page Layout' },
  { id: 'review', label: 'Review' },
  { id: 'forms', label: 'Forms' },
  { id: 'protect', label: 'Protect' },
];

const STAMPS: StampPreset[] = [
  'APPROVED',
  'CONFIDENTIAL',
  'DRAFT',
  'FINAL',
  'REVIEWED',
  'PAID',
  'REJECTED',
];

export const RibbonToolbar: React.FC<RibbonToolbarProps> = (props) => {
  const { activeRibbon, onSelectRibbon, activeTool, onSelectTool, hasDoc } = props;
  const [fileMenuOpen, setFileMenuOpen] = useState(false);

  const toolCls = (tool: ToolMode, size: 'lg' | 'sm' = 'lg') =>
    `ribbon-btn-${size} ${activeTool === tool ? 'active' : ''}`;

  return (
    <div className="ribbon-container">
      {/* Ribbon Tabs Bar */}
      <div className="ribbon-tabs-bar">
        <button
          className="ribbon-file-btn"
          onClick={() => setFileMenuOpen((v) => !v)}
        >
          File
        </button>

        {RIBBON_TABS.map((t) => (
          <button
            key={t.id}
            className={`ribbon-tab-btn ${activeRibbon === t.id ? 'active' : ''}`}
            onClick={() => onSelectRibbon(t.id)}
          >
            {t.label}
          </button>
        ))}

        <div className="ribbon-tabs-right">
          <button
            className="ribbon-btn-sm"
            onClick={props.onToggleFind}
            disabled={!hasDoc}
            title="Find in Document (Ctrl+F)"
          >
            <Search size={14} />
            <span>Find</span>
          </button>
        </div>
      </div>

      {/* File Backstage Dropdown */}
      {fileMenuOpen && (
        <>
          <div className="file-menu-backdrop" onClick={() => setFileMenuOpen(false)} />
          <div className="file-menu-dropdown" role="menu">
            <button
              className="file-menu-item"
              onClick={() => {
                setFileMenuOpen(false);
                props.onOpenFile();
              }}
            >
              <FolderOpen size={15} />
              <span>Open PDF / Office / Image...</span>
              <span className="file-menu-shortcut">Ctrl+O</span>
            </button>
            <button
              className="file-menu-item"
              onClick={() => {
                setFileMenuOpen(false);
                props.onNewBlank();
              }}
            >
              <FilePlus2 size={15} />
              <span>New Blank PDF</span>
            </button>
            <button
              className="file-menu-item"
              onClick={() => {
                setFileMenuOpen(false);
                props.onLoadSample();
              }}
            >
              <Sparkles size={15} />
              <span>Open Interactive Sample PDF</span>
            </button>
            <div className="file-menu-sep" />
            <button
              className="file-menu-item"
              disabled={!hasDoc}
              onClick={() => {
                setFileMenuOpen(false);
                props.onSave();
              }}
            >
              <Save size={15} />
              <span>Save</span>
              <span className="file-menu-shortcut">Ctrl+S</span>
            </button>
            <button
              className="file-menu-item"
              disabled={!hasDoc}
              onClick={() => {
                setFileMenuOpen(false);
                props.onSaveAs();
              }}
            >
              <FileOutput size={15} />
              <span>Save As...</span>
              <span className="file-menu-shortcut">Ctrl+Shift+S</span>
            </button>
            <button
              className="file-menu-item"
              disabled={!hasDoc}
              onClick={() => {
                setFileMenuOpen(false);
                props.onPrint();
              }}
            >
              <Printer size={15} />
              <span>Print</span>
              <span className="file-menu-shortcut">Ctrl+P</span>
            </button>
            <div className="file-menu-sep" />
            <button
              className="file-menu-item"
              disabled={!hasDoc}
              onClick={() => {
                setFileMenuOpen(false);
                props.onOpenProperties();
              }}
            >
              <Info size={15} />
              <span>Document Properties...</span>
            </button>
          </div>
        </>
      )}

      {/* Ribbon Command Body */}
      <div className="ribbon-body">
        {activeRibbon === 'home' && (
          <>
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className={toolCls('select')}
                  onClick={() => onSelectTool('select')}
                  disabled={!hasDoc}
                >
                  <MousePointer2 size={18} />
                  <span>Select</span>
                </button>
                <button
                  className={toolCls('hand')}
                  onClick={() => onSelectTool('hand')}
                  disabled={!hasDoc}
                >
                  <Hand size={18} />
                  <span>Hand</span>
                </button>
                <button
                  className={toolCls('edit-text')}
                  onClick={() => onSelectTool('edit-text')}
                  disabled={!hasDoc}
                  title="Click any text in the PDF to edit it inline"
                >
                  <FileEdit size={18} />
                  <span>Edit Text</span>
                </button>
              </div>
              <div className="ribbon-group-label">Tools</div>
            </div>

            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className={toolCls('highlight')}
                  onClick={() => onSelectTool('highlight')}
                  disabled={!hasDoc}
                >
                  <Highlighter size={18} />
                  <span>Highlight</span>
                </button>
                <button
                  className={toolCls('text')}
                  onClick={() => onSelectTool('text')}
                  disabled={!hasDoc}
                >
                  <Type size={18} />
                  <span>Type Text</span>
                </button>
                <button
                  className={toolCls('note')}
                  onClick={() => onSelectTool('note')}
                  disabled={!hasDoc}
                >
                  <MessageSquarePlus size={18} />
                  <span>Add Note</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenSignature}
                  disabled={!hasDoc}
                >
                  <Signature size={18} />
                  <span>QuickSign</span>
                </button>
              </div>
              <div className="ribbon-group-label">Markup &amp; Sign</div>
            </div>

            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button className="ribbon-btn-lg" onClick={props.onMergePdfs}>
                  <Combine size={18} />
                  <span>Combine</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenSplit}
                  disabled={!hasDoc}
                >
                  <Scissors size={18} />
                  <span>Split</span>
                </button>
                <div className="ribbon-stack">
                  <button
                    className="ribbon-btn-sm"
                    onClick={() => props.onRotatePage(90)}
                    disabled={!hasDoc}
                  >
                    <RotateCw size={14} />
                    <span>Rotate Right</span>
                  </button>
                  <button
                    className="ribbon-btn-sm"
                    onClick={props.onOpenOrganizer}
                    disabled={!hasDoc}
                  >
                    <LayoutGrid size={14} />
                    <span>Organize Pages</span>
                  </button>
                </div>
              </div>
              <div className="ribbon-group-label">Pages</div>
            </div>

            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className="ribbon-btn-lg"
                  onClick={() => props.onOpenConvert('docx')}
                  disabled={!hasDoc}
                >
                  <FileText size={18} />
                  <span>To Word</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={() => props.onOpenConvert('xlsx')}
                  disabled={!hasDoc}
                >
                  <FileSpreadsheet size={18} />
                  <span>To Excel</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenOcr}
                  disabled={!hasDoc}
                >
                  <ScanText size={18} />
                  <span>OCR</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenCompress}
                  disabled={!hasDoc}
                >
                  <Minimize2 size={18} />
                  <span>Optimize</span>
                </button>
              </div>
              <div className="ribbon-group-label">Convert &amp; Optimize</div>
            </div>
          </>
        )}

        {activeRibbon === 'convert' && (
          <>
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className="ribbon-btn-lg"
                  onClick={() => props.onOpenConvert('from-files')}
                >
                  <FileUp size={18} />
                  <span>From Office</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={() => props.onOpenConvert('from-images')}
                >
                  <Images size={18} />
                  <span>Images to PDF</span>
                </button>
                <button className="ribbon-btn-lg" onClick={props.onMergePdfs}>
                  <Combine size={18} />
                  <span>Combine PDFs</span>
                </button>
              </div>
              <div className="ribbon-group-label">Create PDF</div>
            </div>

            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className="ribbon-btn-lg"
                  onClick={() => props.onOpenConvert('docx')}
                  disabled={!hasDoc}
                >
                  <FileText size={18} />
                  <span>To Word</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={() => props.onOpenConvert('xlsx')}
                  disabled={!hasDoc}
                >
                  <FileSpreadsheet size={18} />
                  <span>To Excel</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={() => props.onOpenConvert('images')}
                  disabled={!hasDoc}
                >
                  <Images size={18} />
                  <span>To Image</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={() => props.onOpenConvert('text')}
                  disabled={!hasDoc}
                >
                  <FileOutput size={18} />
                  <span>To Text</span>
                </button>
              </div>
              <div className="ribbon-group-label">Export PDF</div>
            </div>

            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenOcr}
                  disabled={!hasDoc}
                >
                  <ScanText size={18} />
                  <span>OCR Scan</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenCompress}
                  disabled={!hasDoc}
                >
                  <Minimize2 size={18} />
                  <span>Compress PDF</span>
                </button>
              </div>
              <div className="ribbon-group-label">Recognition &amp; Size</div>
            </div>
          </>
        )}

        {activeRibbon === 'edit' && (
          <>
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className={toolCls('edit-text')}
                  onClick={() => onSelectTool('edit-text')}
                  disabled={!hasDoc}
                >
                  <FileEdit size={18} />
                  <span>Edit Text</span>
                </button>
                <button
                  className={toolCls('text')}
                  onClick={() => onSelectTool('text')}
                  disabled={!hasDoc}
                >
                  <Type size={18} />
                  <span>Add Text</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onInsertImage}
                  disabled={!hasDoc}
                >
                  <ImagePlus size={18} />
                  <span>Add Image</span>
                </button>
              </div>
              <div className="ribbon-group-label">Content</div>
            </div>

            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className={toolCls('redact')}
                  onClick={() => onSelectTool('redact')}
                  disabled={!hasDoc}
                >
                  <EyeOff size={18} />
                  <span>Redact</span>
                </button>
                <button
                  className={toolCls('whiteout')}
                  onClick={() => onSelectTool('whiteout')}
                  disabled={!hasDoc}
                >
                  <Eraser size={18} />
                  <span>Whiteout</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenCrop}
                  disabled={!hasDoc}
                >
                  <Crop size={18} />
                  <span>Crop Pages</span>
                </button>
              </div>
              <div className="ribbon-group-label">Modify &amp; Redact</div>
            </div>

            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenWatermark}
                  disabled={!hasDoc}
                >
                  <Droplets size={18} />
                  <span>Watermark</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenHeaderFooter}
                  disabled={!hasDoc}
                >
                  <Heading size={18} />
                  <span>Header/Footer</span>
                </button>
              </div>
              <div className="ribbon-group-label">Page Marks &amp; Bates</div>
            </div>
          </>
        )}

        {activeRibbon === 'layout' && (
          <>
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenOrganizer}
                  disabled={!hasDoc}
                >
                  <LayoutGrid size={18} />
                  <span>Page Grid</span>
                </button>
                <button className="ribbon-btn-lg" onClick={props.onMergePdfs}>
                  <Combine size={18} />
                  <span>Merge PDF</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenSplit}
                  disabled={!hasDoc}
                >
                  <Scissors size={18} />
                  <span>Split PDF</span>
                </button>
              </div>
              <div className="ribbon-group-label">Organize</div>
            </div>

            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onInsertBlankPage}
                  disabled={!hasDoc}
                >
                  <FilePlus2 size={18} />
                  <span>Blank Page</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onInsertFromFile}
                  disabled={!hasDoc}
                >
                  <FileUp size={18} />
                  <span>Insert PDF</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenCrop}
                  disabled={!hasDoc}
                >
                  <Crop size={18} />
                  <span>Crop</span>
                </button>
              </div>
              <div className="ribbon-group-label">Insert &amp; Size</div>
            </div>

            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className="ribbon-btn-lg"
                  onClick={() => props.onRotatePage(-90)}
                  disabled={!hasDoc}
                >
                  <RotateCcw size={18} />
                  <span>Rotate Left</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={() => props.onRotatePage(90)}
                  disabled={!hasDoc}
                >
                  <RotateCw size={18} />
                  <span>Rotate Right</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onDeletePage}
                  disabled={!hasDoc}
                >
                  <Trash2 size={18} />
                  <span>Delete Page</span>
                </button>
              </div>
              <div className="ribbon-group-label">Current Page</div>
            </div>
          </>
        )}

        {activeRibbon === 'review' && (
          <>
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className={toolCls('highlight')}
                  onClick={() => onSelectTool('highlight')}
                  disabled={!hasDoc}
                >
                  <Highlighter size={18} />
                  <span>Highlight</span>
                </button>
                <div className="ribbon-stack">
                  <button
                    className={toolCls('underline', 'sm')}
                    onClick={() => onSelectTool('underline')}
                    disabled={!hasDoc}
                  >
                    <Underline size={14} />
                    <span>Underline</span>
                  </button>
                  <button
                    className={toolCls('strikethrough', 'sm')}
                    onClick={() => onSelectTool('strikethrough')}
                    disabled={!hasDoc}
                  >
                    <Strikethrough size={14} />
                    <span>Strikeout</span>
                  </button>
                </div>
              </div>
              <div className="ribbon-group-label">Markup</div>
            </div>

            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className={toolCls('pen')}
                  onClick={() => onSelectTool('pen')}
                  disabled={!hasDoc}
                >
                  <PenTool size={18} />
                  <span>Draw Pen</span>
                </button>
                <div className="ribbon-stack">
                  <button
                    className={toolCls('rect', 'sm')}
                    onClick={() => onSelectTool('rect')}
                    disabled={!hasDoc}
                  >
                    <Square size={14} />
                    <span>Rectangle</span>
                  </button>
                  <button
                    className={toolCls('ellipse', 'sm')}
                    onClick={() => onSelectTool('ellipse')}
                    disabled={!hasDoc}
                  >
                    <Circle size={14} />
                    <span>Oval</span>
                  </button>
                </div>
                <div className="ribbon-stack">
                  <button
                    className={toolCls('line', 'sm')}
                    onClick={() => onSelectTool('line')}
                    disabled={!hasDoc}
                  >
                    <Minus size={14} />
                    <span>Line</span>
                  </button>
                  <button
                    className={toolCls('arrow', 'sm')}
                    onClick={() => onSelectTool('arrow')}
                    disabled={!hasDoc}
                  >
                    <ArrowUpRight size={14} />
                    <span>Arrow</span>
                  </button>
                </div>
              </div>
              <div className="ribbon-group-label">Drawing &amp; Shapes</div>
            </div>

            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className={toolCls('note')}
                  onClick={() => onSelectTool('note')}
                  disabled={!hasDoc}
                >
                  <MessageSquarePlus size={18} />
                  <span>Sticky Note</span>
                </button>
                <button
                  className={toolCls('stamp')}
                  onClick={() => onSelectTool('stamp')}
                  disabled={!hasDoc}
                >
                  <Stamp size={18} />
                  <span>Stamp</span>
                </button>
                <select
                  className="select"
                  style={{ width: 128, height: 28, fontSize: 11.5 }}
                  value={props.activeStamp}
                  onChange={(e) => {
                    props.onSelectStamp(e.target.value as StampPreset);
                    if (hasDoc) onSelectTool('stamp');
                  }}
                  disabled={!hasDoc}
                >
                  {STAMPS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="ribbon-group-label">Comments &amp; Stamps</div>
            </div>
          </>
        )}

        {activeRibbon === 'forms' && (
          <>
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className={toolCls('select')}
                  onClick={() => onSelectTool('select')}
                  disabled={!hasDoc}
                >
                  <MousePointer2 size={18} />
                  <span>Fill Form</span>
                </button>
                <button
                  className={toolCls('form-text')}
                  onClick={() => onSelectTool('form-text')}
                  disabled={!hasDoc}
                >
                  <FormInput size={18} />
                  <span>Text Field</span>
                </button>
                <button
                  className={toolCls('form-checkbox')}
                  onClick={() => onSelectTool('form-checkbox')}
                  disabled={!hasDoc}
                >
                  <CheckSquare size={18} />
                  <span>Checkbox</span>
                </button>
                <button
                  className={toolCls('form-dropdown')}
                  onClick={() => onSelectTool('form-dropdown')}
                  disabled={!hasDoc}
                >
                  <ListFilter size={18} />
                  <span>Dropdown</span>
                </button>
              </div>
              <div className="ribbon-group-label">Form Fields</div>
            </div>

            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenSignature}
                  disabled={!hasDoc}
                >
                  <Signature size={18} />
                  <span>Sign Field</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onFlattenForms}
                  disabled={!hasDoc}
                  title="Permanently flatten all annotations & form fields into the PDF"
                >
                  <Layers size={18} />
                  <span>Flatten PDF</span>
                </button>
              </div>
              <div className="ribbon-group-label">Finalize</div>
            </div>
          </>
        )}

        {activeRibbon === 'protect' && (
          <>
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenSecurity}
                  disabled={!hasDoc}
                >
                  <Lock size={18} />
                  <span>Password</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onRemovePassword}
                  disabled={!hasDoc}
                >
                  <Unlock size={18} />
                  <span>Unlock PDF</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenSignature}
                  disabled={!hasDoc}
                >
                  <Signature size={18} />
                  <span>Sign PDF</span>
                </button>
              </div>
              <div className="ribbon-group-label">Encryption &amp; Sign</div>
            </div>

            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  className={toolCls('redact')}
                  onClick={() => onSelectTool('redact')}
                  disabled={!hasDoc}
                >
                  <EyeOff size={18} />
                  <span>Redact</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onSanitizeMetadata}
                  disabled={!hasDoc}
                >
                  <ShieldCheck size={18} />
                  <span>Sanitize</span>
                </button>
                <button
                  className="ribbon-btn-lg"
                  onClick={props.onOpenCompress}
                  disabled={!hasDoc}
                >
                  <Minimize2 size={18} />
                  <span>Optimize</span>
                </button>
              </div>
              <div className="ribbon-group-label">Privacy &amp; Optimization</div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
