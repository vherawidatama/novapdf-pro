import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { MessageSquare } from 'lucide-react';
import type {
  PdfAnnotation,
  PdfFormFieldOverlay,
  PdfTextSpan,
  Point,
  SearchMatch,
  StampPreset,
  ToolMode,
} from '../types/pdf';
import {
  extractPageFormFields,
  extractPageTextSpans,
  renderPageToCanvas,
} from '../engine/pdfRenderer';
import { sampleBoxColors } from '../engine/pdfStyleDetector';
import { createId } from '../utils/id';

interface PageCanvasProps {
  proxy: PDFDocumentProxy;
  docVersion: number;
  pageIndex: number; // 0-based
  zoom: number;
  activeTool: ToolMode;
  activeStamp: StampPreset;
  pendingImageDataUrl: string | null;
  pendingSignatureDataUrl: string | null;
  annotations: PdfAnnotation[];
  selectedAnnotationId: string | null;
  formValues: Record<string, string | boolean>;
  searchMatches: SearchMatch[];
  activeMatchGlobalKey: string | null;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (ann: PdfAnnotation) => void;
  onUpdateAnnotation: (id: string, patch: Partial<PdfAnnotation>) => void;
  onFormValueChange: (name: string, value: string | boolean) => void;
  onConsumePendingAsset: () => void;
  pageRef?: (el: HTMLDivElement | null) => void;
}

const DEFAULT_COLORS: Partial<Record<ToolMode, string>> = {
  highlight: '#facc15',
  underline: '#2563eb',
  strikethrough: '#dc2626',
  pen: '#e84c1e',
  rect: '#e84c1e',
  ellipse: '#2563eb',
  line: '#0f172a',
  arrow: '#e84c1e',
  text: '#111827',
  'edit-text': '#111827',
  note: '#f59e0b',
  stamp: '#dc2626',
  redact: '#000000',
  whiteout: '#ffffff',
};

export const PageCanvas: React.FC<PageCanvasProps> = ({
  proxy,
  docVersion,
  pageIndex,
  zoom,
  activeTool,
  activeStamp,
  pendingImageDataUrl,
  pendingSignatureDataUrl,
  annotations,
  selectedAnnotationId,
  formValues,
  searchMatches,
  activeMatchGlobalKey,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateAnnotation,
  onFormValueChange,
  onConsumePendingAsset,
  pageRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 595 * zoom, height: 842 * zoom });
  const [textSpans, setTextSpans] = useState<PdfTextSpan[]>([]);
  const [formFields, setFormFields] = useState<PdfFormFieldOverlay[]>([]);
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);

  // Interactive drawing draft
  const [draft, setDraft] = useState<{
    start: Point;
    current: Point;
    points: Point[];
  } | null>(null);

  // Moving / resizing selected annotation
  const dragOpRef = useRef<{
    mode: 'move' | 'resize';
    annId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    let cancelRender: (() => void) | null = null;

    (async () => {
      try {
        const page = await proxy.getPage(pageIndex + 1);
        if (cancelled) return;
        if (canvasRef.current) {
          const res = await renderPageToCanvas(page, canvasRef.current, zoom);
          cancelRender = res.cancel;
          if (!cancelled) {
            setSize({ width: res.width, height: res.height });
          }
        }
        const [spans, fields] = await Promise.all([
          extractPageTextSpans(page, pageIndex),
          extractPageFormFields(page, pageIndex),
        ]);
        if (!cancelled) {
          setTextSpans(spans);
          setFormFields(fields);
        }
      } catch {
        // Render cancelled during fast zoom
      }
    })();

    return () => {
      cancelled = true;
      cancelRender?.();
    };
  }, [proxy, docVersion, pageIndex, zoom]);

  const getNormPoint = (e: React.PointerEvent | PointerEvent): Point => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const isDragDrawTool = (tool: ToolMode) =>
    [
      'highlight',
      'underline',
      'strikethrough',
      'pen',
      'rect',
      'ellipse',
      'line',
      'arrow',
      'redact',
      'whiteout',
      'form-text',
      'form-dropdown',
    ].includes(tool);

  const handleOverlayPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (activeTool === 'hand') return;

    const target = e.target as HTMLElement;
    if (
      target.closest('.ann-box') ||
      target.closest('.acroform-input') ||
      target.closest('.edit-text-hotspot')
    ) {
      return;
    }

    onSelectAnnotation(null);
    setEditingAnnId(null);

    const pt = getNormPoint(e);

    // Click-to-place tools
    if (activeTool === 'signature' && pendingSignatureDataUrl) {
      const id = createId('sig');
      onAddAnnotation({
        id,
        pageIndex,
        type: 'signature',
        x: Math.max(0, pt.x - 0.12),
        y: Math.max(0, pt.y - 0.04),
        width: 0.24,
        height: 0.08,
        color: '#000000',
        opacity: 1,
        strokeWidth: 1,
        imageDataUrl: pendingSignatureDataUrl,
      });
      onSelectAnnotation(id);
      onConsumePendingAsset();
      return;
    }

    if (activeTool === 'image' && pendingImageDataUrl) {
      const id = createId('img');
      onAddAnnotation({
        id,
        pageIndex,
        type: 'image',
        x: Math.max(0, pt.x - 0.14),
        y: Math.max(0, pt.y - 0.1),
        width: 0.28,
        height: 0.2,
        color: '#000000',
        opacity: 1,
        strokeWidth: 1,
        imageDataUrl: pendingImageDataUrl,
      });
      onSelectAnnotation(id);
      onConsumePendingAsset();
      return;
    }

    if (activeTool === 'text') {
      const id = createId('txt');
      onAddAnnotation({
        id,
        pageIndex,
        type: 'text',
        x: pt.x,
        y: pt.y,
        width: 0.26,
        height: 0.045,
        color: DEFAULT_COLORS.text || '#111827',
        opacity: 1,
        strokeWidth: 1,
        text: 'Type text here...',
        fontSize: 13,
        fontFamily: 'Helvetica',
      });
      onSelectAnnotation(id);
      setEditingAnnId(id);
      return;
    }

    if (activeTool === 'note') {
      const id = createId('note');
      onAddAnnotation({
        id,
        pageIndex,
        type: 'note',
        x: pt.x,
        y: pt.y,
        width: 0.04,
        height: 0.03,
        color: '#f59e0b',
        opacity: 1,
        strokeWidth: 1,
        text: 'Review comment...',
        createdAt: new Date().toISOString(),
      });
      onSelectAnnotation(id);
      setEditingAnnId(id);
      return;
    }

    if (activeTool === 'stamp') {
      const id = createId('stamp');
      const stampColors: Record<string, string> = {
        APPROVED: '#15803d',
        CONFIDENTIAL: '#dc2626',
        DRAFT: '#d97706',
        FINAL: '#1d4ed8',
        REVIEWED: '#0f766e',
        PAID: '#15803d',
        REJECTED: '#b91c1c',
      };
      onAddAnnotation({
        id,
        pageIndex,
        type: 'stamp',
        x: Math.max(0, pt.x - 0.11),
        y: Math.max(0, pt.y - 0.025),
        width: 0.22,
        height: 0.055,
        color: stampColors[activeStamp] || '#dc2626',
        opacity: 0.92,
        strokeWidth: 2,
        stampLabel: activeStamp,
      });
      onSelectAnnotation(id);
      return;
    }

    if (activeTool === 'form-checkbox') {
      const id = createId('fchk');
      onAddAnnotation({
        id,
        pageIndex,
        type: 'form-checkbox',
        x: pt.x,
        y: pt.y,
        width: 0.03,
        height: 0.022,
        color: '#2563eb',
        opacity: 1,
        strokeWidth: 1,
        fieldName: `CheckBox_${id.slice(-4)}`,
        checked: false,
      });
      onSelectAnnotation(id);
      return;
    }

    if (isDragDrawTool(activeTool)) {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setDraft({ start: pt, current: pt, points: [pt] });
    }
  };

  const handleOverlayPointerMove = (e: React.PointerEvent) => {
    if (dragOpRef.current) {
      const op = dragOpRef.current;
      const dx = (e.clientX - op.startClientX) / Math.max(size.width, 1);
      const dy = (e.clientY - op.startClientY) / Math.max(size.height, 1);
      if (op.mode === 'move') {
        onUpdateAnnotation(op.annId, {
          x: Math.max(0, Math.min(1 - op.origW, op.origX + dx)),
          y: Math.max(0, Math.min(1 - op.origH, op.origY + dy)),
        });
      } else {
        onUpdateAnnotation(op.annId, {
          width: Math.max(0.02, Math.min(1 - op.origX, op.origW + dx)),
          height: Math.max(0.015, Math.min(1 - op.origY, op.origH + dy)),
        });
      }
      return;
    }

    if (!draft) return;
    const pt = getNormPoint(e);
    setDraft((prev) =>
      prev
        ? {
            start: prev.start,
            current: pt,
            points: activeTool === 'pen' ? [...prev.points, pt] : [prev.start, pt],
          }
        : null
    );
  };

  const handleOverlayPointerUp = () => {
    if (dragOpRef.current) {
      dragOpRef.current = null;
      return;
    }
    if (!draft) return;

    const minX = Math.min(draft.start.x, draft.current.x);
    const minY = Math.min(draft.start.y, draft.current.y);
    const w = Math.abs(draft.current.x - draft.start.x);
    const h = Math.abs(draft.current.y - draft.start.y);

    if (activeTool === 'pen' && draft.points.length >= 2) {
      const xs = draft.points.map((p) => p.x);
      const ys = draft.points.map((p) => p.y);
      const px = Math.min(...xs);
      const py = Math.min(...ys);
      const id = createId('pen');
      onAddAnnotation({
        id,
        pageIndex,
        type: 'pen',
        x: px,
        y: py,
        width: Math.max(0.01, Math.max(...xs) - px),
        height: Math.max(0.01, Math.max(...ys) - py),
        points: draft.points,
        color: DEFAULT_COLORS.pen || '#e84c1e',
        opacity: 1,
        strokeWidth: 2.5,
      });
      onSelectAnnotation(id);
    } else if (w > 0.006 || h > 0.006) {
      const id = createId(activeTool);
      const isLine = activeTool === 'line' || activeTool === 'arrow';
      onAddAnnotation({
        id,
        pageIndex,
        type: activeTool as PdfAnnotation['type'],
        x: minX,
        y: minY,
        width: Math.max(w, 0.015),
        height: Math.max(h, activeTool === 'underline' ? 0.012 : 0.018),
        points: isLine ? [draft.start, draft.current] : undefined,
        color: DEFAULT_COLORS[activeTool] || '#e84c1e',
        opacity: activeTool === 'highlight' ? 0.36 : 1,
        strokeWidth: 2,
        fieldName:
          activeTool === 'form-text'
            ? `TextField_${id.slice(-4)}`
            : activeTool === 'form-dropdown'
              ? `Dropdown_${id.slice(-4)}`
              : undefined,
        options:
          activeTool === 'form-dropdown' ? ['Option 1', 'Option 2', 'Option 3'] : undefined,
      });
      onSelectAnnotation(id);
    }

    setDraft(null);
  };

  const startMoveOrResize = (
    e: React.PointerEvent,
    ann: PdfAnnotation,
    mode: 'move' | 'resize'
  ) => {
    e.stopPropagation();
    onSelectAnnotation(ann.id);
    (overlayRef.current as HTMLElement | null)?.setPointerCapture(e.pointerId);
    dragOpRef.current = {
      mode,
      annId: ann.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: ann.x,
      origY: ann.y,
      origW: ann.width,
      origH: ann.height,
    };
  };

  const cursorStyle =
    activeTool === 'hand'
      ? 'grab'
      : activeTool === 'select'
        ? 'default'
        : activeTool === 'text' || activeTool === 'edit-text'
          ? 'text'
          : 'crosshair';

  return (
    <div
      ref={pageRef}
      className="pdf-page-wrapper"
      data-page-index={pageIndex}
      style={{ width: size.width, height: size.height }}
    >
      <canvas ref={canvasRef} className="pdf-page-canvas" />

      <div
        ref={overlayRef}
        className="pdf-overlay-layer"
        style={{ cursor: cursorStyle }}
        onPointerDown={handleOverlayPointerDown}
        onPointerMove={handleOverlayPointerMove}
        onPointerUp={handleOverlayPointerUp}
      >
        {/* Search match highlights */}
        {searchMatches.map((m) => {
          const key = `${m.pageIndex}_${m.spanIndex}`;
          return (
            <div
              key={key}
              className={`search-highlight-rect ${activeMatchGlobalKey === key ? 'active' : ''}`}
              style={{
                left: `${m.x * 100}%`,
                top: `${m.y * 100}%`,
                width: `${m.width * 100}%`,
                height: `${m.height * 100}%`,
              }}
            />
          );
        })}

        {/* Smart Edit-Text Hotspots */}
        {activeTool === 'edit-text' &&
          textSpans
            .filter((span) => {
              const cx = span.x + span.width / 2;
              const cy = span.y + span.height / 2;
              return !annotations.some(
                (a) =>
                  a.type === 'edit-text' &&
                  cx >= (a.origX ?? a.x) - 0.004 &&
                  cx <= (a.origX ?? a.x) + (a.origWidth ?? a.width) + 0.004 &&
                  cy >= (a.origY ?? a.y) - 0.003 &&
                  cy <= (a.origY ?? a.y) + (a.origHeight ?? a.height) + 0.003
              );
            })
            .map((span, idx) => (
              <div
                key={`span_${idx}`}
                className="edit-text-hotspot"
                title={`Click to edit (${span.rawFontName || span.fontFamily || 'Auto'} ${span.fontSize}pt${span.fontBold ? ' Bold' : ''}${span.fontItalic ? ' Italic' : ''}): "${span.str}"`}
                style={{
                  left: `${span.x * 100}%`,
                  top: `${span.y * 100}%`,
                  width: `${Math.max(span.width * 100, 1.5)}%`,
                  height: `${Math.max(span.height * 100, 1.1)}%`,
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  let sampledTextColor = '#111827';
                  let sampledBgColor = '#ffffff';
                  const canvas = canvasRef.current;
                  const ctx = canvas?.getContext('2d');
                  if (canvas && ctx) {
                    const colors = sampleBoxColors(
                      ctx,
                      canvas.width,
                      canvas.height,
                      span.x * canvas.width,
                      span.y * canvas.height,
                      span.width * canvas.width,
                      span.height * canvas.height
                    );
                    sampledTextColor = colors.textHex;
                    sampledBgColor = colors.bgHex;
                  }
                  // Calibrate font size & detect justified alignment against original PDF line width
                  let calibratedFontSize = Math.max(6, Math.min(72, span.fontSize || 11));
                  let detectedAlign: 'left' | 'center' | 'right' | 'justify' = 'left';
                  if (canvas && ctx) {
                    const testFamily =
                      span.wordFamily ||
                      (span.fontFamily === 'TimesRoman'
                        ? 'Times New Roman'
                        : span.fontFamily === 'Courier'
                          ? 'Courier New'
                          : 'Arial');
                    ctx.save();
                    ctx.font = `${span.fontItalic ? 'italic ' : ''}${span.fontBold ? '700 ' : '400 '}${calibratedFontSize}px "${testFamily}", sans-serif`;
                    const measuredPt = ctx.measureText(span.str).width;
                    ctx.restore();
                    const origWidthPt = span.width * (size.width / Math.max(zoom, 0.1));
                    const wordCount = span.str.trim().split(/\s+/).length;
                    if (measuredPt > origWidthPt * 1.02 && origWidthPt > 40) {
                      const ratio = Math.max(0.84, origWidthPt / measuredPt);
                      calibratedFontSize = Math.round(calibratedFontSize * ratio * 10) / 10;
                    } else if (
                      wordCount >= 4 &&
                      origWidthPt > measuredPt * 1.025 &&
                      origWidthPt < measuredPt * 1.45 &&
                      span.width > 0.45
                    ) {
                      detectedAlign = 'justify';
                    }
                  }

                  const id = createId('edittxt');
                  onAddAnnotation({
                    id,
                    pageIndex,
                    type: 'edit-text',
                    x: span.x,
                    y: span.y,
                    width: Math.min(0.96 - span.x, span.width + (detectedAlign === 'justify' ? 0 : 0.012)),
                    height: span.height,
                    origX: span.x,
                    origY: span.y,
                    origWidth: span.width,
                    origHeight: span.height,
                    color: sampledTextColor,
                    coverColor: sampledBgColor,
                    opacity: 1,
                    strokeWidth: 1,
                    text: span.str,
                    fontSize: calibratedFontSize,
                    fontFamily: span.fontFamily || 'Helvetica',
                    cssFontFamily: span.wordFamily,
                    rawFontName: span.rawFontName,
                    fontBold: Boolean(span.fontBold),
                    fontItalic: Boolean(span.fontItalic),
                    textAlign: detectedAlign,
                  });
                  onSelectAnnotation(id);
                  setEditingAnnId(id);
                }}
              />
            ))}

        {/* Live AcroForm Overlays */}
        {activeTool === 'select' &&
          formFields.map((field) => {
            const currentVal = formValues[field.name];
            const style: React.CSSProperties = {
              left: `${field.x * 100}%`,
              top: `${field.y * 100}%`,
              width: `${field.width * 100}%`,
              height: `${field.height * 100}%`,
            };
            if (field.type === 'checkbox') {
              const checked =
                typeof currentVal === 'boolean' ? currentVal : Boolean(field.checked);
              return (
                <input
                  key={field.id}
                  type="checkbox"
                  className="acroform-input"
                  style={{ ...style, cursor: 'pointer' }}
                  checked={checked}
                  disabled={field.readOnly}
                  title={field.name}
                  onChange={(e) => onFormValueChange(field.name, e.target.checked)}
                />
              );
            }
            if (field.type === 'dropdown' && field.options?.length) {
              const val = typeof currentVal === 'string' ? currentVal : field.value;
              return (
                <select
                  key={field.id}
                  className="acroform-input"
                  style={style}
                  value={val}
                  disabled={field.readOnly}
                  title={field.name}
                  onChange={(e) => onFormValueChange(field.name, e.target.value)}
                >
                  {field.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              );
            }
            const val = typeof currentVal === 'string' ? currentVal : field.value;
            return (
              <input
                key={field.id}
                type="text"
                className="acroform-input"
                style={style}
                value={val}
                disabled={field.readOnly}
                placeholder={field.name}
                onChange={(e) => onFormValueChange(field.name, e.target.value)}
              />
            );
          })}

        {/* SVG Layer for vector annotations (pen, line, arrow) & live draft */}
        <svg
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
          }}
          viewBox={`0 0 ${Math.max(size.width, 1)} ${Math.max(size.height, 1)}`}
        >
          {annotations
            .filter((a) => a.type === 'pen' || a.type === 'line' || a.type === 'arrow')
            .map((a) => {
              const pts = a.points || [];
              if (a.type === 'pen' && pts.length > 1) {
                const d = pts
                  .map(
                    (p, i) =>
                      `${i === 0 ? 'M' : 'L'} ${(p.x * size.width).toFixed(1)} ${(
                        p.y * size.height
                      ).toFixed(1)}`
                  )
                  .join(' ');
                return (
                  <path
                    key={a.id}
                    d={d}
                    fill="none"
                    stroke={a.color}
                    strokeWidth={a.strokeWidth * zoom}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={a.opacity}
                  />
                );
              }
              if ((a.type === 'line' || a.type === 'arrow') && pts.length >= 2) {
                const x1 = pts[0].x * size.width;
                const y1 = pts[0].y * size.height;
                const x2 = pts[pts.length - 1].x * size.width;
                const y2 = pts[pts.length - 1].y * size.height;
                const angle = Math.atan2(y2 - y1, x2 - x1);
                const head = Math.max(10, a.strokeWidth * 4) * zoom;
                const hx1 = x2 - head * Math.cos(angle - Math.PI / 6);
                const hy1 = y2 - head * Math.sin(angle - Math.PI / 6);
                const hx2 = x2 - head * Math.cos(angle + Math.PI / 6);
                const hy2 = y2 - head * Math.sin(angle + Math.PI / 6);

                return (
                  <g key={a.id} opacity={a.opacity}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={a.color}
                      strokeWidth={a.strokeWidth * zoom}
                      strokeLinecap="round"
                    />
                    {a.type === 'arrow' && (
                      <path
                        d={`M ${hx1} ${hy1} L ${x2} ${y2} L ${hx2} ${hy2}`}
                        fill="none"
                        stroke={a.color}
                        strokeWidth={a.strokeWidth * zoom}
                        strokeLinecap="round"
                      />
                    )}
                  </g>
                );
              }
              return null;
            })}

          {/* Live drawing preview */}
          {draft && activeTool === 'pen' && draft.points.length > 1 && (
            <path
              d={draft.points
                .map(
                  (p, i) =>
                    `${i === 0 ? 'M' : 'L'} ${(p.x * size.width).toFixed(1)} ${(
                      p.y * size.height
                    ).toFixed(1)}`
                )
                .join(' ')}
              fill="none"
              stroke={DEFAULT_COLORS.pen}
              strokeWidth={2.5 * zoom}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {draft && (activeTool === 'line' || activeTool === 'arrow') && (
            <line
              x1={draft.start.x * size.width}
              y1={draft.start.y * size.height}
              x2={draft.current.x * size.width}
              y2={draft.current.y * size.height}
              stroke={DEFAULT_COLORS[activeTool] || '#e84c1e'}
              strokeWidth={2 * zoom}
              strokeDasharray="4 3"
            />
          )}
        </svg>

        {/* Live rect draft preview */}
        {draft && activeTool !== 'pen' && activeTool !== 'line' && activeTool !== 'arrow' && (
          <div
            style={{
              position: 'absolute',
              left: `${Math.min(draft.start.x, draft.current.x) * 100}%`,
              top: `${Math.min(draft.start.y, draft.current.y) * 100}%`,
              width: `${Math.abs(draft.current.x - draft.start.x) * 100}%`,
              height: `${Math.abs(draft.current.y - draft.start.y) * 100}%`,
              border: '1.5px dashed var(--accent)',
              background:
                activeTool === 'redact'
                  ? 'rgba(0,0,0,0.65)'
                  : activeTool === 'highlight'
                    ? 'rgba(250, 204, 21, 0.35)'
                    : 'rgba(232, 76, 30, 0.12)',
              pointerEvents: 'none',
            }}
          />
        )}

        {/* Tight Original-Text Cover Layer for Edit-Text (stays locked to exact original footprint) */}
        {annotations
          .filter((a) => a.type === 'edit-text')
          .map((ann) => {
            const ox = ann.origX ?? ann.x;
            const oy = ann.origY ?? ann.y;
            const ow = ann.origWidth ?? ann.width;
            const oh = ann.origHeight ?? ann.height;
            return (
              <div
                key={`cover_${ann.id}`}
                style={{
                  position: 'absolute',
                  left: `calc(${ox * 100}% - 1px)`,
                  top: `calc(${oy * 100}% - 1px)`,
                  width: `calc(${ow * 100}% + 2px)`,
                  height: `calc(${oh * 100}% + 2px)`,
                  background: ann.coverColor || '#ffffff',
                  pointerEvents: 'none',
                }}
              />
            );
          })}

        {/* Interactive Annotation Boxes */}
        {annotations.map((ann) => {
          const selected = ann.id === selectedAnnotationId;
          const isEditing = editingAnnId === ann.id;
          const isTextBox = ann.type === 'text' || ann.type === 'edit-text';
          const baseStyle: React.CSSProperties = {
            left: `${ann.x * 100}%`,
            top: `${ann.y * 100}%`,
            width: `${ann.width * 100}%`,
            height: `${ann.height * 100}%`,
            cursor: isTextBox ? 'text' : 'move',
          };

          return (
            <div
              key={ann.id}
              className={`ann-box ${selected ? 'selected' : ''}`}
              style={baseStyle}
              onPointerDown={(e) => {
                if (isEditing) {
                  e.stopPropagation();
                  return;
                }
                if (isTextBox) {
                  e.stopPropagation();
                  onSelectAnnotation(ann.id);
                  return;
                }
                startMoveOrResize(e, ann, 'move');
              }}
              onClick={(e) => {
                if (isTextBox && !isEditing) {
                  e.stopPropagation();
                  onSelectAnnotation(ann.id);
                  setEditingAnnId(ann.id);
                }
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (isTextBox || ann.type === 'note') {
                  setEditingAnnId(ann.id);
                }
              }}
            >
              {/* Unobtrusive left-margin drag grip for text/edit-text so users only move when intentional */}
              {selected && isTextBox && (
                <div
                  title="Drag to move text box"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setEditingAnnId(null);
                    startMoveOrResize(e, ann, 'move');
                  }}
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    position: 'absolute',
                    top: -2,
                    left: -18,
                    width: 15,
                    height: 16,
                    borderRadius: '3px 0 0 3px',
                    background: 'var(--accent)',
                    color: '#ffffff',
                    fontSize: 10,
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'grab',
                    userSelect: 'none',
                    zIndex: 30,
                  }}
                >
                  ⋮⋮
                </div>
              )}

              {ann.type === 'highlight' && (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    background: ann.color,
                    opacity: ann.opacity,
                    mixBlendMode: 'multiply',
                  }}
                />
              )}

              {ann.type === 'underline' && (
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: Math.max(2, ann.strokeWidth * zoom),
                    background: ann.color,
                    opacity: ann.opacity,
                  }}
                />
              )}

              {ann.type === 'strikethrough' && (
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: '50%',
                    height: Math.max(2, ann.strokeWidth * zoom),
                    background: ann.color,
                    opacity: ann.opacity,
                  }}
                />
              )}

              {ann.type === 'rect' && (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    border: `${Math.max(1.5, ann.strokeWidth * zoom)}px solid ${ann.color}`,
                    background:
                      ann.fillColor && ann.fillColor !== 'transparent'
                        ? ann.fillColor
                        : 'transparent',
                    opacity: ann.opacity,
                  }}
                />
              )}

              {ann.type === 'ellipse' && (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    borderRadius: '50%',
                    border: `${Math.max(1.5, ann.strokeWidth * zoom)}px solid ${ann.color}`,
                    background:
                      ann.fillColor && ann.fillColor !== 'transparent'
                        ? ann.fillColor
                        : 'transparent',
                    opacity: ann.opacity,
                  }}
                />
              )}

              {ann.type === 'redact' && (
                <div style={{ width: '100%', height: '100%', background: '#000000' }} />
              )}

              {ann.type === 'whiteout' && (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    background: '#ffffff',
                    border: selected ? '1px dashed #94a3b8' : 'none',
                  }}
                />
              )}

              {(ann.type === 'text' || ann.type === 'edit-text') && (() => {
                const isMultiLine = (ann.text || '').includes('\n');
                const fontParts: string[] = [];
                if (ann.cssFontFamily) fontParts.push(`"${ann.cssFontFamily}"`);
                if (ann.fontFamily === 'TimesRoman') {
                  fontParts.push("'Times New Roman'", 'Georgia', 'serif');
                } else if (ann.fontFamily === 'Courier') {
                  fontParts.push("'Courier New'", 'Consolas', 'monospace');
                } else {
                  fontParts.push('Arial', 'Helvetica', 'sans-serif');
                }
                const resolvedFontCss = fontParts.join(', ');

                return (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      background: 'transparent',
                      padding: 0,
                    }}
                  >
                    {isEditing ? (
                      <textarea
                        autoFocus
                        wrap={isMultiLine ? 'soft' : 'off'}
                        value={ann.text || ''}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          const lineCount = nextVal.split('\n').length;
                          const baseH = ann.origHeight ?? ann.height;
                          onUpdateAnnotation(ann.id, {
                            text: nextVal,
                            height: lineCount > 1 ? Math.max(baseH * lineCount * 1.05, ann.height) : baseH,
                          });
                        }}
                        onBlur={() => setEditingAnnId(null)}
                        style={{
                          width: '100%',
                          height: '100%',
                          padding: 0,
                          margin: 0,
                          border: 'none',
                          outline: 'none',
                          resize: 'none',
                          overflow: 'hidden',
                          whiteSpace: isMultiLine || ann.textAlign === 'justify' ? 'pre-wrap' : 'pre',
                          textAlign: ann.textAlign || 'left',
                          textAlignLast: ann.textAlign === 'justify' ? 'justify' : undefined,
                          background: 'transparent',
                          color: ann.color,
                          fontSize: (ann.fontSize || 13) * zoom,
                          lineHeight: 1.12,
                          fontWeight: ann.fontBold ? 700 : 400,
                          fontStyle: ann.fontItalic ? 'italic' : 'normal',
                          fontFamily: resolvedFontCss,
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '100%',
                          color: ann.color,
                          fontSize: (ann.fontSize || 13) * zoom,
                          fontWeight: ann.fontBold ? 700 : 400,
                          fontStyle: ann.fontItalic ? 'italic' : 'normal',
                          fontFamily: resolvedFontCss,
                          whiteSpace: isMultiLine || ann.textAlign === 'justify' ? 'normal' : 'pre',
                          textAlign: ann.textAlign || 'left',
                          textAlignLast: ann.textAlign === 'justify' ? 'justify' : undefined,
                          lineHeight: 1.12,
                          opacity: ann.opacity,
                        }}
                      >
                        {ann.text}
                      </div>
                    )}
                  </div>
                );
              })()}

              {ann.type === 'note' && (
                <div style={{ position: 'relative' }}>
                  <div
                    style={{
                      width: 24 * zoom,
                      height: 24 * zoom,
                      borderRadius: 5,
                      background: '#facc15',
                      border: '1.5px solid #a16207',
                      color: '#422006',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
                    }}
                    title={ann.text}
                  >
                    <MessageSquare size={13 * zoom} />
                  </div>
                  {(selected || isEditing) && (
                    <div
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 28 * zoom,
                        width: 200,
                        padding: 8,
                        borderRadius: 7,
                        background: '#fef9c3',
                        border: '1px solid #ca8a04',
                        color: '#422006',
                        boxShadow: '0 6px 16px rgba(0,0,0,0.18)',
                        zIndex: 25,
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <textarea
                        value={ann.text || ''}
                        onChange={(e) => onUpdateAnnotation(ann.id, { text: e.target.value })}
                        rows={3}
                        style={{
                          width: '100%',
                          border: 'none',
                          background: 'transparent',
                          color: '#422006',
                          fontSize: 12,
                          outline: 'none',
                          resize: 'vertical',
                        }}
                        placeholder="Add comment note..."
                      />
                    </div>
                  )}
                </div>
              )}

              {ann.type === 'stamp' && (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    border: `${Math.max(2, 2.5 * zoom)}px solid ${ann.color}`,
                    borderRadius: 5,
                    background: `${ann.color}18`,
                    color: ann.color,
                    fontWeight: 800,
                    letterSpacing: '0.08em',
                    fontSize: Math.max(10, ann.height * size.height * 0.44),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: ann.opacity,
                  }}
                >
                  {(ann.stampLabel || 'APPROVED').toUpperCase()}
                </div>
              )}

              {(ann.type === 'image' || ann.type === 'signature') && ann.imageDataUrl && (
                <img
                  src={ann.imageDataUrl}
                  alt={ann.type}
                  draggable={false}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'contain',
                    opacity: ann.opacity,
                    display: 'block',
                  }}
                />
              )}

              {ann.type === 'form-text' && (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    border: '1.5px solid #2563eb',
                    background: 'rgba(219, 234, 254, 0.72)',
                    color: '#1e3a8a',
                    fontSize: 11 * zoom,
                    padding: '2px 5px',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  {ann.fieldValue || ann.fieldName || 'Text Field'}
                </div>
              )}

              {ann.type === 'form-checkbox' && (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    border: '1.5px solid #2563eb',
                    background: 'rgba(219, 234, 254, 0.75)',
                    color: '#1d4ed8',
                    fontWeight: 800,
                    fontSize: 13 * zoom,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {ann.checked ? '✓' : ''}
                </div>
              )}

              {ann.type === 'form-dropdown' && (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    border: '1.5px solid #2563eb',
                    background: 'rgba(219, 234, 254, 0.75)',
                    color: '#1e3a8a',
                    fontSize: 11 * zoom,
                    padding: '2px 6px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>{ann.fieldValue || ann.options?.[0] || 'Dropdown'}</span>
                  <span>▾</span>
                </div>
              )}

              {selected && ann.type !== 'note' && ann.type !== 'pen' && (
                <div
                  className="ann-resize-handle"
                  onPointerDown={(e) => startMoveOrResize(e, ann, 'resize')}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
