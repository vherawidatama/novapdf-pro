import React, { useState } from 'react';
import {
  Droplets,
  Heading,
  Lock,
  Minimize2,
  Scissors,
  Crop,
  Info,
  KeyRound,
  X,
} from 'lucide-react';
import type {
  CompressOptions,
  DocumentMetadata,
  HeaderFooterOptions,
  SecurityOptions,
  WatermarkOptions,
} from '../../types/pdf';
import { formatBytes } from '../../utils/id';

/* ---------------- Watermark Modal ---------------- */
export const WatermarkModal: React.FC<{
  onClose: () => void;
  onApply: (opts: WatermarkOptions) => Promise<void>;
}> = ({ onClose, onApply }) => {
  const [opts, setOpts] = useState<WatermarkOptions>({
    type: 'text',
    text: 'CONFIDENTIAL',
    fontSize: 52,
    color: '#94a3b8',
    opacity: 0.28,
    rotation: 45,
    position: 'center',
    pageRange: 'all',
  });
  const [busy, setBusy] = useState(false);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Droplets size={17} style={{ color: 'var(--accent)' }} />
            Apply Watermark
          </h2>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div className="field-group">
            <label>Watermark Text</label>
            <input
              className="input"
              value={opts.text}
              onChange={(e) => setOpts({ ...opts, text: e.target.value })}
            />
          </div>
          <div className="field-row">
            <div className="field-group">
              <label>Font Size (pt)</label>
              <input
                className="input"
                type="number"
                min={12}
                max={140}
                value={opts.fontSize}
                onChange={(e) => setOpts({ ...opts, fontSize: Number(e.target.value) || 48 })}
              />
            </div>
            <div className="field-group">
              <label>Rotation (degrees)</label>
              <input
                className="input"
                type="number"
                min={-180}
                max={180}
                value={opts.rotation}
                onChange={(e) => setOpts({ ...opts, rotation: Number(e.target.value) || 0 })}
              />
            </div>
          </div>
          <div className="field-row">
            <div className="field-group">
              <label>Position</label>
              <select
                className="select"
                value={opts.position}
                onChange={(e) =>
                  setOpts({ ...opts, position: e.target.value as WatermarkOptions['position'] })
                }
              >
                <option value="center">Center</option>
                <option value="tile">Tiled Pattern</option>
                <option value="top">Top</option>
                <option value="bottom">Bottom</option>
              </select>
            </div>
            <div className="field-group">
              <label>Color</label>
              <input
                className="input"
                type="color"
                style={{ height: 34, padding: 3 }}
                value={opts.color}
                onChange={(e) => setOpts({ ...opts, color: e.target.value })}
              />
            </div>
          </div>
          <div className="field-row">
            <div className="field-group">
              <label>Opacity ({Math.round(opts.opacity * 100)}%)</label>
              <input
                type="range"
                min={5}
                max={90}
                value={Math.round(opts.opacity * 100)}
                onChange={(e) => setOpts({ ...opts, opacity: Number(e.target.value) / 100 })}
                style={{ accentColor: 'var(--accent)' }}
              />
            </div>
            <div className="field-group">
              <label>Page Range (e.g. all, 1-3, 5)</label>
              <input
                className="input"
                value={opts.pageRange}
                onChange={(e) => setOpts({ ...opts, pageRange: e.target.value })}
              />
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onApply(opts);
                onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Applying...' : 'Apply Watermark'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------------- Header, Footer & Bates Modal ---------------- */
export const HeaderFooterModal: React.FC<{
  onClose: () => void;
  onApply: (opts: HeaderFooterOptions) => Promise<void>;
}> = ({ onClose, onApply }) => {
  const [opts, setOpts] = useState<HeaderFooterOptions>({
    headerLeft: '{filename}',
    headerCenter: '',
    headerRight: '{date}',
    footerLeft: '',
    footerCenter: 'Page {page} of {total}',
    footerRight: '{bates}',
    fontSize: 9.5,
    color: '#334155',
    margin: 26,
    startNumber: 1,
    batesPrefix: 'DOC-',
    batesDigits: 5,
    pageRange: 'all',
  });
  const [busy, setBusy] = useState(false);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Heading size={17} style={{ color: 'var(--accent)' }} />
            Header, Footer &amp; Page / Bates Numbers
          </h2>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Tokens: <code>{'{page}'}</code>, <code>{'{total}'}</code>, <code>{'{date}'}</code>,{' '}
            <code>{'{filename}'}</code>, <code>{'{bates}'}</code>
          </div>
          <div className="field-row-3">
            <div className="field-group">
              <label>Header Left</label>
              <input
                className="input"
                value={opts.headerLeft}
                onChange={(e) => setOpts({ ...opts, headerLeft: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>Header Center</label>
              <input
                className="input"
                value={opts.headerCenter}
                onChange={(e) => setOpts({ ...opts, headerCenter: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>Header Right</label>
              <input
                className="input"
                value={opts.headerRight}
                onChange={(e) => setOpts({ ...opts, headerRight: e.target.value })}
              />
            </div>
          </div>
          <div className="field-row-3">
            <div className="field-group">
              <label>Footer Left</label>
              <input
                className="input"
                value={opts.footerLeft}
                onChange={(e) => setOpts({ ...opts, footerLeft: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>Footer Center</label>
              <input
                className="input"
                value={opts.footerCenter}
                onChange={(e) => setOpts({ ...opts, footerCenter: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>Footer Right</label>
              <input
                className="input"
                value={opts.footerRight}
                onChange={(e) => setOpts({ ...opts, footerRight: e.target.value })}
              />
            </div>
          </div>
          <div className="field-row-3">
            <div className="field-group">
              <label>Bates Prefix</label>
              <input
                className="input"
                value={opts.batesPrefix}
                onChange={(e) => setOpts({ ...opts, batesPrefix: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label>Start #</label>
              <input
                className="input"
                type="number"
                min={1}
                value={opts.startNumber}
                onChange={(e) => setOpts({ ...opts, startNumber: Number(e.target.value) || 1 })}
              />
            </div>
            <div className="field-group">
              <label>Page Range</label>
              <input
                className="input"
                value={opts.pageRange}
                onChange={(e) => setOpts({ ...opts, pageRange: e.target.value })}
              />
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onApply(opts);
                onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Applying...' : 'Apply Header & Footer'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------------- Security / AES-256 Encryption Modal ---------------- */
export const SecurityModal: React.FC<{
  onClose: () => void;
  onApply: (opts: SecurityOptions) => Promise<void>;
}> = ({ onClose, onApply }) => {
  const [opts, setOpts] = useState<SecurityOptions>({
    userPassword: '',
    ownerPassword: '',
    allowPrint: true,
    allowCopy: false,
    allowModify: false,
    allowAnnotate: true,
  });
  const [busy, setBusy] = useState(false);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Lock size={17} style={{ color: 'var(--accent)' }} />
            Encrypt PDF (AES-256 Password Security)
          </h2>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div className="field-group">
            <label>Open Password (required to view PDF)</label>
            <input
              className="input"
              type="password"
              placeholder="Enter document open password"
              value={opts.userPassword}
              onChange={(e) => setOpts({ ...opts, userPassword: e.target.value })}
            />
          </div>
          <div className="field-group">
            <label>Permissions / Owner Password (optional)</label>
            <input
              className="input"
              type="password"
              placeholder="Leave blank to reuse open password"
              value={opts.ownerPassword}
              onChange={(e) => setOpts({ ...opts, ownerPassword: e.target.value })}
            />
          </div>
          <div
            style={{
              padding: 12,
              borderRadius: 8,
              border: '1px solid var(--border-subtle)',
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: 10,
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={opts.allowPrint}
                onChange={(e) => setOpts({ ...opts, allowPrint: e.target.checked })}
              />
              Allow Printing
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={opts.allowCopy}
                onChange={(e) => setOpts({ ...opts, allowCopy: e.target.checked })}
              />
              Allow Copy Text
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={opts.allowModify}
                onChange={(e) => setOpts({ ...opts, allowModify: e.target.checked })}
              />
              Allow Editing
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={opts.allowAnnotate}
                onChange={(e) => setOpts({ ...opts, allowAnnotate: e.target.checked })}
              />
              Allow Comments &amp; Forms
            </label>
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={busy || (!opts.userPassword && !opts.ownerPassword)}
            onClick={async () => {
              setBusy(true);
              try {
                await onApply(opts);
                onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Encrypting...' : 'Encrypt & Protect PDF'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------------- Compress / Optimize Modal ---------------- */
export const CompressModal: React.FC<{
  currentSize: number;
  onClose: () => void;
  onCompress: (
    opts: CompressOptions,
    onProgress: (c: number, t: number) => void
  ) => Promise<{ newSize: number }>;
}> = ({ currentSize, onClose, onCompress }) => {
  const [level, setLevel] = useState<CompressOptions['level']>('medium');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [resultSize, setResultSize] = useState<number | null>(null);

  const presets: Record<CompressOptions['level'], { label: string; desc: string; dpi: number; q: number }> = {
    lossless: { label: 'Lossless Structure', desc: 'Cleans unused objects & enables object streams (keeps sharp vector text).', dpi: 150, q: 0.95 },
    medium: { label: 'Balanced (150 DPI)', desc: 'Ideal for sharing & email with clear readability.', dpi: 150, q: 0.78 },
    strong: { label: 'Web Compact (110 DPI)', desc: 'Significantly smaller file size for portals & uploads.', dpi: 110, q: 0.62 },
    extreme: { label: 'Maximum Shrink (85 DPI)', desc: 'Smallest possible file size for tight upload limits.', dpi: 85, q: 0.45 },
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Minimize2 size={17} style={{ color: 'var(--accent)' }} />
            Compress &amp; Optimize PDF
          </h2>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div className="info-kv">
            <span>Current Document Size</span>
            <span>{formatBytes(currentSize)}</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(Object.keys(presets) as CompressOptions['level'][]).map((k) => (
              <label
                key={k}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: `1px solid ${level === k ? 'var(--accent)' : 'var(--border-subtle)'}`,
                  background: level === k ? 'var(--accent-soft)' : 'transparent',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="compress_level"
                  checked={level === k}
                  onChange={() => setLevel(k)}
                  style={{ marginTop: 3 }}
                />
                <div>
                  <div style={{ fontWeight: 600 }}>{presets[k].label}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    {presets[k].desc}
                  </div>
                </div>
              </label>
            ))}
          </div>

          {progress && (
            <div>
              <div style={{ fontSize: 12, marginBottom: 5 }}>
                Optimizing page {progress.current} of {progress.total}...
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${(progress.current / Math.max(progress.total, 1)) * 100}%` }}
                />
              </div>
            </div>
          )}

          {resultSize !== null && (
            <div
              style={{
                padding: 10,
                borderRadius: 8,
                background: 'var(--accent-soft)',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              Optimized Size: {formatBytes(resultSize)} (
              {currentSize > 0
                ? `${Math.max(0, Math.round((1 - resultSize / currentSize) * 100))}% smaller`
                : 'Done'}
              )
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Close
          </button>
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const p = presets[level];
                const res = await onCompress(
                  { level, dpi: p.dpi, jpegQuality: p.q },
                  (c, t) => setProgress({ current: c, total: t })
                );
                setResultSize(res.newSize);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Optimizing...' : 'Optimize PDF Now'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------------- Split PDF Modal ---------------- */
export const SplitModal: React.FC<{
  pageCount: number;
  onClose: () => void;
  onSplit: (mode: 'every' | 'ranges' | 'extract', value: string) => Promise<void>;
}> = ({ pageCount, onClose, onSplit }) => {
  const [mode, setMode] = useState<'every' | 'ranges' | 'extract'>('every');
  const [everyN, setEveryN] = useState('1');
  const [ranges, setRanges] = useState(`1-${Math.max(1, Math.floor(pageCount / 2))}; ${Math.min(pageCount, Math.floor(pageCount / 2) + 1)}-${pageCount}`);
  const [extractRange, setExtractRange] = useState('1');
  const [busy, setBusy] = useState(false);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Scissors size={17} style={{ color: 'var(--accent)' }} />
            Split or Extract Pages ({pageCount} Total)
          </h2>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div className="tab-pills">
            <button
              className={`tab-pill ${mode === 'every' ? 'active' : ''}`}
              onClick={() => setMode('every')}
            >
              Every N Pages
            </button>
            <button
              className={`tab-pill ${mode === 'ranges' ? 'active' : ''}`}
              onClick={() => setMode('ranges')}
            >
              Custom Ranges
            </button>
            <button
              className={`tab-pill ${mode === 'extract' ? 'active' : ''}`}
              onClick={() => setMode('extract')}
            >
              Extract to Tab
            </button>
          </div>

          {mode === 'every' && (
            <div className="field-group">
              <label>Split into separate PDF files every N pages</label>
              <input
                className="input"
                type="number"
                min={1}
                max={pageCount}
                value={everyN}
                onChange={(e) => setEveryN(e.target.value)}
              />
            </div>
          )}

          {mode === 'ranges' && (
            <div className="field-group">
              <label>Page ranges separated by semicolons (e.g. 1-2; 3-5; 6)</label>
              <input
                className="input"
                value={ranges}
                onChange={(e) => setRanges(e.target.value)}
              />
            </div>
          )}

          {mode === 'extract' && (
            <div className="field-group">
              <label>Pages to extract into a new open tab (e.g. 1, 3-4)</label>
              <input
                className="input"
                value={extractRange}
                onChange={(e) => setExtractRange(e.target.value)}
              />
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const val = mode === 'every' ? everyN : mode === 'ranges' ? ranges : extractRange;
                await onSplit(mode, val);
                onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Processing...' : mode === 'extract' ? 'Extract to New Tab' : 'Split & Save Files'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------------- Crop Pages Modal ---------------- */
export const CropModal: React.FC<{
  onClose: () => void;
  onApply: (margins: { top: number; right: number; bottom: number; left: number }, range: string) => Promise<void>;
}> = ({ onClose, onApply }) => {
  const [top, setTop] = useState(24);
  const [right, setRight] = useState(24);
  const [bottom, setBottom] = useState(24);
  const [left, setLeft] = useState(24);
  const [range, setRange] = useState('all');
  const [busy, setBusy] = useState(false);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Crop size={17} style={{ color: 'var(--accent)' }} />
            Crop Page Margins (Points)
          </h2>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div className="field-row">
            <div className="field-group">
              <label>Top Margin (pt)</label>
              <input className="input" type="number" min={0} max={300} value={top} onChange={(e) => setTop(Number(e.target.value) || 0)} />
            </div>
            <div className="field-group">
              <label>Bottom Margin (pt)</label>
              <input className="input" type="number" min={0} max={300} value={bottom} onChange={(e) => setBottom(Number(e.target.value) || 0)} />
            </div>
            <div className="field-group">
              <label>Left Margin (pt)</label>
              <input className="input" type="number" min={0} max={300} value={left} onChange={(e) => setLeft(Number(e.target.value) || 0)} />
            </div>
            <div className="field-group">
              <label>Right Margin (pt)</label>
              <input className="input" type="number" min={0} max={300} value={right} onChange={(e) => setRight(Number(e.target.value) || 0)} />
            </div>
          </div>
          <div className="field-group">
            <label>Apply to Pages (all or e.g. 1-3)</label>
            <input className="input" value={range} onChange={(e) => setRange(e.target.value)} />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onApply({ top, right, bottom, left }, range);
                onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Cropping...' : 'Apply Crop'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------------- Document Properties Modal ---------------- */
export const PropertiesModal: React.FC<{
  metadata: DocumentMetadata;
  onClose: () => void;
  onSave: (meta: Partial<DocumentMetadata>) => Promise<void>;
}> = ({ metadata, onClose, onSave }) => {
  const [form, setForm] = useState({
    title: metadata.title,
    author: metadata.author,
    subject: metadata.subject,
    keywords: metadata.keywords,
    creator: metadata.creator,
  });
  const [busy, setBusy] = useState(false);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Info size={17} style={{ color: 'var(--accent)' }} />
            Document Properties
          </h2>
          <button className="icon-btn" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="modal-body">
          <div className="field-group">
            <label>Title</label>
            <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div className="field-group">
            <label>Author</label>
            <input className="input" value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} />
          </div>
          <div className="field-group">
            <label>Subject</label>
            <input className="input" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
          </div>
          <div className="field-group">
            <label>Keywords (comma-separated)</label>
            <input className="input" value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} />
          </div>
          <div className="field-group">
            <label>Creator Application</label>
            <input className="input" value={form.creator} onChange={(e) => setForm({ ...form, creator: e.target.value })} />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onSave(form);
                onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Saving...' : 'Save Properties'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------------- Password Unlock Prompt Modal ---------------- */
export const PasswordPromptModal: React.FC<{
  fileName: string;
  incorrect?: boolean;
  onCancel: () => void;
  onSubmit: (password: string) => void;
}> = ({ fileName, incorrect, onCancel, onSubmit }) => {
  const [pw, setPw] = useState('');
  return (
    <div className="modal-backdrop">
      <div className="modal-box" style={{ maxWidth: 420 }}>
        <div className="modal-header">
          <h2>
            <KeyRound size={17} style={{ color: 'var(--accent)' }} />
            Password Protected PDF
          </h2>
          <button className="icon-btn" onClick={onCancel}><X size={16} /></button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(pw);
          }}
        >
          <div className="modal-body">
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              <strong>{fileName}</strong> is encrypted. Enter the document password to unlock it.
            </div>
            {incorrect && (
              <div style={{ fontSize: 12, color: 'var(--danger)', fontWeight: 600 }}>
                Incorrect password. Please try again.
              </div>
            )}
            <input
              autoFocus
              type="password"
              className="input"
              placeholder="Document password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
            />
          </div>
          <div className="modal-footer">
            <button type="button" className="btn" onClick={onCancel}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={!pw}>Unlock PDF</button>
          </div>
        </form>
      </div>
    </div>
  );
};
