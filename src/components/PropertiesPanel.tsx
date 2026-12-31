import React from 'react';
import { Trash2, Copy, X } from 'lucide-react';
import type { PdfAnnotation } from '../types/pdf';

interface PropertiesPanelProps {
  annotation: PdfAnnotation;
  onUpdate: (patch: Partial<PdfAnnotation>) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onClose: () => void;
}

const SWATCHES = [
  '#111827',
  '#e84c1e',
  '#dc2626',
  '#f59e0b',
  '#facc15',
  '#15803d',
  '#0ea5e9',
  '#2563eb',
  '#ffffff',
];

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  annotation,
  onUpdate,
  onDelete,
  onDuplicate,
  onClose,
}) => {
  const isTextLike = annotation.type === 'text' || annotation.type === 'edit-text';
  const isShape = annotation.type === 'rect' || annotation.type === 'ellipse';
  const isForm =
    annotation.type === 'form-text' ||
    annotation.type === 'form-checkbox' ||
    annotation.type === 'form-dropdown';

  return (
    <aside className="properties-panel">
      <div className="sidebar-header">
        <span style={{ textTransform: 'capitalize' }}>{annotation.type} Properties</span>
        <button className="icon-btn" style={{ width: 24, height: 24 }} onClick={onClose}>
          <X size={14} />
        </button>
      </div>

      {/* Color */}
      {annotation.type !== 'image' &&
        annotation.type !== 'signature' &&
        annotation.type !== 'redact' &&
        annotation.type !== 'whiteout' && (
          <div className="prop-section">
            <span className="prop-label">Color</span>
            <div className="swatch-row">
              {SWATCHES.map((c) => (
                <button
                  key={c}
                  className={`color-swatch ${annotation.color === c ? 'selected' : ''}`}
                  style={{
                    background: c,
                    boxShadow: c === '#ffffff' ? 'inset 0 0 0 1px #cbd5e1' : undefined,
                  }}
                  onClick={() => onUpdate({ color: c })}
                  title={c}
                />
              ))}
            </div>
          </div>
        )}

      {/* Shape Fill */}
      {isShape && (
        <div className="prop-section">
          <span className="prop-label">Fill Color</span>
          <div className="swatch-row">
            <button
              className="btn btn-sm"
              onClick={() => onUpdate({ fillColor: 'transparent' })}
            >
              None
            </button>
            {SWATCHES.slice(1, 7).map((c) => (
              <button
                key={c}
                className={`color-swatch ${annotation.fillColor === c ? 'selected' : ''}`}
                style={{ background: c }}
                onClick={() => onUpdate({ fillColor: c })}
              />
            ))}
          </div>
        </div>
      )}

      {/* Text / Note Content */}
      {(isTextLike || annotation.type === 'note') && (
        <div className="prop-section">
          <span className="prop-label">Text Content</span>
          <textarea
            className="textarea"
            rows={3}
            value={annotation.text || ''}
            onChange={(e) => onUpdate({ text: e.target.value })}
          />
        </div>
      )}

      {/* Font Controls */}
      {isTextLike && (
        <div className="prop-section" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {annotation.rawFontName && (
            <div
              style={{
                fontSize: 11,
                padding: '4px 8px',
                borderRadius: 5,
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                fontWeight: 600,
              }}
            >
              Auto-Detected Font: {annotation.rawFontName}
            </div>
          )}
          <div className="field-group">
            <label>Font Family</label>
            <select
              className="select"
              value={annotation.cssFontFamily || annotation.fontFamily || 'Arial'}
              onChange={(e) => {
                const chosen = e.target.value;
                const pdfFam: PdfAnnotation['fontFamily'] =
                  chosen === 'Times New Roman' ||
                  chosen === 'Georgia' ||
                  chosen === 'Cambria' ||
                  chosen === 'Bookman Old Style' ||
                  chosen === 'Book Antiqua' ||
                  chosen === 'Garamond'
                    ? 'TimesRoman'
                    : chosen === 'Courier New' || chosen === 'Consolas'
                      ? 'Courier'
                      : 'Helvetica';
                onUpdate({
                  fontFamily: pdfFam,
                  cssFontFamily: chosen,
                  loadedFontName: undefined,
                });
              }}
            >
              <option value="Arial">Helvetica / Arial (Sans)</option>
              <option value="Calibri">Calibri</option>
              <option value="Segoe UI">Segoe UI</option>
              <option value="Tahoma">Tahoma</option>
              <option value="Verdana">Verdana</option>
              <option value="Times New Roman">Times New Roman (Serif)</option>
              <option value="Bookman Old Style">Bookman Old Style</option>
              <option value="Book Antiqua">Book Antiqua</option>
              <option value="Cambria">Cambria</option>
              <option value="Georgia">Georgia</option>
              <option value="Garamond">Garamond</option>
              <option value="Courier New">Courier New (Mono)</option>
              <option value="Consolas">Consolas</option>
            </select>
          </div>
          <div className="field-row">
            <div className="field-group">
              <label>Size (pt)</label>
              <input
                className="input"
                type="number"
                min={7}
                max={72}
                value={annotation.fontSize || 13}
                onChange={(e) => onUpdate({ fontSize: Number(e.target.value) || 13 })}
              />
            </div>
            <div className="field-group">
              <label>Style</label>
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  className={`btn btn-sm ${annotation.fontBold ? 'btn-primary' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => onUpdate({ fontBold: !annotation.fontBold })}
                >
                  B
                </button>
                <button
                  className={`btn btn-sm ${annotation.fontItalic ? 'btn-primary' : ''}`}
                  style={{ flex: 1, fontStyle: 'italic' }}
                  onClick={() => onUpdate({ fontItalic: !annotation.fontItalic })}
                >
                  I
                </button>
              </div>
            </div>
          </div>
          <div className="field-group">
            <label>Alignment</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
              {(
                [
                  ['left', 'Left'],
                  ['center', 'Center'],
                  ['right', 'Right'],
                  ['justify', 'Justify'],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  className={`btn btn-sm ${(annotation.textAlign || 'left') === val ? 'btn-primary' : ''}`}
                  style={{ padding: '0 4px', fontSize: 11 }}
                  onClick={() => onUpdate({ textAlign: val })}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
          {annotation.type === 'edit-text' && (
            <div className="field-group">
              <label>Background Cover Color (Auto-Detected)</label>
              <input
                className="input"
                type="color"
                style={{ height: 32, padding: 3 }}
                value={annotation.coverColor || '#ffffff'}
                onChange={(e) => onUpdate({ coverColor: e.target.value })}
              />
            </div>
          )}
        </div>
      )}

      {/* Stamp Label */}
      {annotation.type === 'stamp' && (
        <div className="prop-section">
          <span className="prop-label">Stamp Text</span>
          <input
            className="input"
            value={annotation.stampLabel || ''}
            onChange={(e) => onUpdate({ stampLabel: e.target.value })}
          />
        </div>
      )}

      {/* Form Field Controls */}
      {isForm && (
        <div className="prop-section" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="field-group">
            <label>Field Name</label>
            <input
              className="input"
              value={annotation.fieldName || ''}
              onChange={(e) => onUpdate({ fieldName: e.target.value })}
            />
          </div>
          {annotation.type === 'form-text' && (
            <div className="field-group">
              <label>Default Value</label>
              <input
                className="input"
                value={annotation.fieldValue || ''}
                onChange={(e) => onUpdate({ fieldValue: e.target.value })}
              />
            </div>
          )}
          {annotation.type === 'form-checkbox' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(annotation.checked)}
                onChange={(e) => onUpdate({ checked: e.target.checked })}
              />
              <span>Checked by default</span>
            </label>
          )}
          {annotation.type === 'form-dropdown' && (
            <div className="field-group">
              <label>Options (comma separated)</label>
              <input
                className="input"
                value={(annotation.options || []).join(', ')}
                onChange={(e) =>
                  onUpdate({
                    options: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
              />
            </div>
          )}
        </div>
      )}

      {/* Opacity & Stroke */}
      <div className="prop-section" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="field-group">
          <label>Opacity ({Math.round(annotation.opacity * 100)}%)</label>
          <input
            type="range"
            min={10}
            max={100}
            value={Math.round(annotation.opacity * 100)}
            onChange={(e) => onUpdate({ opacity: Number(e.target.value) / 100 })}
            style={{ accentColor: 'var(--accent)' }}
          />
        </div>
        {['pen', 'rect', 'ellipse', 'line', 'arrow', 'underline', 'strikethrough'].includes(
          annotation.type
        ) && (
          <div className="field-group">
            <label>Stroke Width ({annotation.strokeWidth}px)</label>
            <input
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={annotation.strokeWidth}
              onChange={(e) => onUpdate({ strokeWidth: Number(e.target.value) })}
              style={{ accentColor: 'var(--accent)' }}
            />
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="prop-section" style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-sm" style={{ flex: 1 }} onClick={onDuplicate}>
          <Copy size={13} /> Duplicate
        </button>
        <button className="btn btn-sm btn-danger" style={{ flex: 1 }} onClick={onDelete}>
          <Trash2 size={13} /> Delete
        </button>
      </div>
    </aside>
  );
};
