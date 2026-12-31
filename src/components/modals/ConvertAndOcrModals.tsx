import React, { useState } from 'react';
import {
  FileText,
  FileSpreadsheet,
  Images,
  FileOutput,
  ScanText,
  Copy,
  Download,
  FileUp,
  X,
} from 'lucide-react';
import type { OcrProgress } from '../../engine/pdfOcr';
import type { DocxConversionMode, OcrLang } from '../../engine/pdfConverter';

export type ConvertPreset = 'docx' | 'xlsx' | 'images' | 'text' | 'from-files' | 'from-images';

export const ConvertModal: React.FC<{
  initialPreset: ConvertPreset;
  hasDoc: boolean;
  onClose: () => void;
  onRunExport: (params: {
    target: 'docx' | 'xlsx' | 'images' | 'text';
    pageRange: string;
    docxMode: DocxConversionMode;
    ocrLanguage: OcrLang;
    imageFormat: 'png' | 'jpeg';
    dpi: number;
    onProgress: (c: number, t: number, status?: string) => void;
  }) => Promise<void>;
  onImportToPdf: (kind: 'office' | 'images') => Promise<void>;
}> = ({ initialPreset, hasDoc, onClose, onRunExport, onImportToPdf }) => {
  const [preset, setPreset] = useState<ConvertPreset>(initialPreset);
  const [pageRange, setPageRange] = useState('all');
  const [docxMode, setDocxMode] = useState<DocxConversionMode>('smart-ocr');
  const [ocrLanguage, setOcrLanguage] = useState<OcrLang>('eng+ind');
  const [imageFormat, setImageFormat] = useState<'png' | 'jpeg'>('png');
  const [dpi, setDpi] = useState(150);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ c: number; t: number; status?: string } | null>(null);

  const isImport = preset === 'from-files' || preset === 'from-images';

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <FileOutput size={17} style={{ color: 'var(--accent)' }} />
            Convert Documents
          </h2>
          <button className="icon-btn" onClick={onClose} disabled={busy}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            <button
              className={`btn btn-sm ${preset === 'docx' ? 'btn-primary' : ''}`}
              disabled={!hasDoc || busy}
              onClick={() => {
                setPreset('docx');
                setErrorMsg(null);
              }}
            >
              <FileText size={13} /> PDF → Word
            </button>
            <button
              className={`btn btn-sm ${preset === 'xlsx' ? 'btn-primary' : ''}`}
              disabled={!hasDoc || busy}
              onClick={() => {
                setPreset('xlsx');
                setErrorMsg(null);
              }}
            >
              <FileSpreadsheet size={13} /> PDF → Excel
            </button>
            <button
              className={`btn btn-sm ${preset === 'images' ? 'btn-primary' : ''}`}
              disabled={!hasDoc || busy}
              onClick={() => {
                setPreset('images');
                setErrorMsg(null);
              }}
            >
              <Images size={13} /> PDF → Images
            </button>
            <button
              className={`btn btn-sm ${preset === 'text' ? 'btn-primary' : ''}`}
              disabled={!hasDoc || busy}
              onClick={() => {
                setPreset('text');
                setErrorMsg(null);
              }}
            >
              <FileOutput size={13} /> PDF → Text
            </button>
            <button
              className={`btn btn-sm ${preset === 'from-files' ? 'btn-primary' : ''}`}
              disabled={busy}
              onClick={() => {
                setPreset('from-files');
                setErrorMsg(null);
              }}
            >
              <FileUp size={13} /> Office → PDF
            </button>
            <button
              className={`btn btn-sm ${preset === 'from-images' ? 'btn-primary' : ''}`}
              disabled={busy}
              onClick={() => {
                setPreset('from-images');
                setErrorMsg(null);
              }}
            >
              <Images size={13} /> Images → PDF
            </button>
          </div>

          {!isImport ? (
            <>
              <div className="field-group">
                <label>Pages to Export (all or e.g. 1-3, 5)</label>
                <input
                  className="input"
                  value={pageRange}
                  disabled={busy}
                  onChange={(e) => setPageRange(e.target.value)}
                />
              </div>

              {preset === 'docx' && (
                <>
                  <div className="field-group">
                    <label>Word Conversion Mode</label>
                    <select
                      className="select"
                      value={docxMode}
                      disabled={busy}
                      onChange={(e) => setDocxMode(e.target.value as DocxConversionMode)}
                    >
                      <option value="smart-ocr">
                        Smart Editable + Auto-OCR (Recommended — handles scanned/image PDFs)
                      </option>
                      <option value="visual">
                        Exact Visual Layout (Embeds high-res PDF pages into Word)
                      </option>
                      <option value="hybrid">
                        Hybrid (Visual page image + Editable OCR/text below)
                      </option>
                      <option value="text-only">
                        Fast Digital Text (No OCR; embeds image if page has no text)
                      </option>
                    </select>
                  </div>

                  {(docxMode === 'smart-ocr' || docxMode === 'hybrid') && (
                    <div className="field-group">
                      <label>Auto-OCR Language (for scanned / image pages)</label>
                      <select
                        className="select"
                        value={ocrLanguage}
                        disabled={busy}
                        onChange={(e) => setOcrLanguage(e.target.value as OcrLang)}
                      >
                        <option value="eng+ind">English + Bahasa Indonesia</option>
                        <option value="ind">Bahasa Indonesia</option>
                        <option value="eng">English</option>
                      </select>
                    </div>
                  )}
                </>
              )}

              {preset === 'images' && (
                <div className="field-row">
                  <div className="field-group">
                    <label>Image Format</label>
                    <select
                      className="select"
                      value={imageFormat}
                      disabled={busy}
                      onChange={(e) => setImageFormat(e.target.value as 'png' | 'jpeg')}
                    >
                      <option value="png">PNG (Lossless)</option>
                      <option value="jpeg">JPEG (Compact)</option>
                    </select>
                  </div>
                  <div className="field-group">
                    <label>Resolution (DPI)</label>
                    <select
                      className="select"
                      value={dpi}
                      disabled={busy}
                      onChange={(e) => setDpi(Number(e.target.value))}
                    >
                      <option value={96}>96 DPI (Screen)</option>
                      <option value={150}>150 DPI (Standard)</option>
                      <option value={300}>300 DPI (Print Quality)</option>
                    </select>
                  </div>
                </div>
              )}

              {progress && (
                <div>
                  <div style={{ fontSize: 12, marginBottom: 4, color: 'var(--text-secondary)' }}>
                    {progress.status || `Exporting page ${progress.c} of ${progress.t}...`}
                  </div>
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${Math.max(8, Math.round((progress.c / Math.max(progress.t, 1)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </>
          ) : (
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: 'var(--bg-sidebar)',
                border: '1px solid var(--border-subtle)',
                fontSize: 12.5,
                color: 'var(--text-secondary)',
              }}
            >
              {preset === 'from-files'
                ? 'Choose a Microsoft Word (.docx), Excel (.xlsx / .csv), HTML, or Text file to convert directly into an editable PDF tab.'
                : 'Select one or more PNG, JPG, or WebP images to combine into a single multi-page PDF document.'}
            </div>
          )}

          {errorMsg && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 7,
                background: 'rgba(220, 38, 38, 0.12)',
                border: '1px solid rgba(220, 38, 38, 0.35)',
                color: 'var(--danger)',
                fontSize: 12,
                fontWeight: 500,
              }}
            >
              Conversion failed: {errorMsg}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={busy || (!isImport && !hasDoc)}
            onClick={async () => {
              setBusy(true);
              setErrorMsg(null);
              setProgress(null);
              try {
                if (isImport) {
                  await onImportToPdf(preset === 'from-files' ? 'office' : 'images');
                } else {
                  await onRunExport({
                    target: preset,
                    pageRange,
                    docxMode,
                    ocrLanguage,
                    imageFormat,
                    dpi,
                    onProgress: (c, t, status) => setProgress({ c, t, status }),
                  });
                }
                onClose();
              } catch (err) {
                setErrorMsg((err as Error)?.message || String(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Converting...' : isImport ? 'Choose Files & Convert' : 'Export Now'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------------- OCR Scanner Modal ---------------- */
export const OcrModal: React.FC<{
  onClose: () => void;
  onRunOcr: (params: {
    language: 'eng' | 'ind' | 'eng+ind';
    pageRange: string;
    makeSearchablePdf: boolean;
    onProgress: (p: OcrProgress) => void;
  }) => Promise<{ fullText: string; openedSearchableTab: boolean }>;
  onDownloadText: (text: string) => void;
}> = ({ onClose, onRunOcr, onDownloadText }) => {
  const [language, setLanguage] = useState<'eng' | 'ind' | 'eng+ind'>('eng+ind');
  const [pageRange, setPageRange] = useState('1');
  const [makeSearchablePdf, setMakeSearchablePdf] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [resultText, setResultText] = useState<string | null>(null);

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <ScanText size={17} style={{ color: 'var(--accent)' }} />
            OCR — Optical Character Recognition
          </h2>
          <button className="icon-btn" onClick={onClose} disabled={busy}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="field-row">
            <div className="field-group">
              <label>Recognition Language</label>
              <select
                className="select"
                value={language}
                disabled={busy}
                onChange={(e) => setLanguage(e.target.value as 'eng' | 'ind' | 'eng+ind')}
              >
                <option value="eng+ind">English + Indonesian</option>
                <option value="eng">English</option>
                <option value="ind">Bahasa Indonesia</option>
              </select>
            </div>
            <div className="field-group">
              <label>Pages to Scan (e.g. 1, 1-3, all)</label>
              <input
                className="input"
                value={pageRange}
                disabled={busy}
                onChange={(e) => setPageRange(e.target.value)}
              />
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={makeSearchablePdf}
              disabled={busy}
              onChange={(e) => setMakeSearchablePdf(e.target.checked)}
            />
            <span>Generate a new Searchable PDF tab with embedded OCR text layer</span>
          </label>

          {progress && (
            <div>
              <div style={{ fontSize: 12, marginBottom: 4 }}>
                Page {progress.page}/{progress.totalPages} — {progress.status} (
                {Math.round(progress.progress * 100)}%)
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${Math.max(6, Math.round(progress.progress * 100))}%` }}
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 7,
                background: 'rgba(220, 38, 38, 0.12)',
                border: '1px solid rgba(220, 38, 38, 0.35)',
                color: 'var(--danger)',
                fontSize: 12,
              }}
            >
              OCR failed: {errorMsg}
            </div>
          )}

          {resultText !== null && (
            <div className="field-group">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label>Recognized Text</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="btn btn-sm"
                    onClick={() => navigator.clipboard?.writeText(resultText)}
                  >
                    <Copy size={12} /> Copy
                  </button>
                  <button className="btn btn-sm" onClick={() => onDownloadText(resultText)}>
                    <Download size={12} /> Save .txt
                  </button>
                </div>
              </div>
              <textarea
                className="textarea"
                rows={8}
                readOnly
                value={resultText}
                style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}
              />
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose} disabled={busy}>
            Close
          </button>
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setErrorMsg(null);
              try {
                const res = await onRunOcr({
                  language,
                  pageRange,
                  makeSearchablePdf,
                  onProgress: setProgress,
                });
                setResultText(res.fullText);
              } catch (err) {
                setErrorMsg((err as Error)?.message || String(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Running OCR...' : 'Start OCR Scan'}
          </button>
        </div>
      </div>
    </div>
  );
};
