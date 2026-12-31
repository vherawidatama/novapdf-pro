import React, { useEffect, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Info } from 'lucide-react';
import type {
  PdfAnnotation,
  SearchMatch,
  StampPreset,
  ToolMode,
  ViewMode,
} from '../types/pdf';
import { PageCanvas } from './PageCanvas';
import { FindBar } from './FindBar';

interface PdfViewportProps {
  proxy: PDFDocumentProxy;
  docVersion: number;
  pageCount: number;
  currentPage: number;
  zoom: number;
  viewMode: ViewMode;
  activeTool: ToolMode;
  activeStamp: StampPreset;
  pendingImageDataUrl: string | null;
  pendingSignatureDataUrl: string | null;
  annotations: PdfAnnotation[];
  selectedAnnotationId: string | null;
  formValues: Record<string, string | boolean>;
  // Search
  findOpen: boolean;
  findQuery: string;
  searchMatches: SearchMatch[];
  activeMatchIndex: number;
  searching: boolean;
  onFindQueryChange: (q: string) => void;
  onFindPrev: () => void;
  onFindNext: () => void;
  onFindClose: () => void;
  // Interactions
  onVisiblePageChange: (page: number) => void;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (ann: PdfAnnotation) => void;
  onUpdateAnnotation: (id: string, patch: Partial<PdfAnnotation>) => void;
  onFormValueChange: (name: string, value: string | boolean) => void;
  onConsumePendingAsset: () => void;
  onCancelTool: () => void;
  scrollToPageSignal: { page: number; seq: number } | null;
}

const TOOL_HINTS: Partial<Record<ToolMode, string>> = {
  'edit-text': 'Click any highlighted text block on the page to edit it inline.',
  text: 'Click anywhere on a page to place a new editable text box.',
  highlight: 'Click and drag across text or an area to highlight.',
  underline: 'Click and drag under text to add an underline.',
  strikethrough: 'Click and drag across text to add a strikethrough.',
  pen: 'Click and drag freely to draw with the pen tool.',
  note: 'Click anywhere on a page to drop a sticky comment note.',
  rect: 'Click and drag to draw a rectangle.',
  ellipse: 'Click and drag to draw an oval or circle.',
  line: 'Click and drag to draw a straight line.',
  arrow: 'Click and drag to draw a directional arrow.',
  stamp: 'Click anywhere on the page to place the selected stamp.',
  signature: 'Click on the page where you want to place your signature.',
  image: 'Click on the page where you want to place the image.',
  redact: 'Click and drag over confidential content to permanently black it out on Save.',
  whiteout: 'Click and drag over content to cover it with whiteout.',
  'form-text': 'Click and drag to draw a new interactive AcroForm text field.',
  'form-checkbox': 'Click anywhere to place a new interactive AcroForm checkbox.',
  'form-dropdown': 'Click and drag to draw a new interactive AcroForm dropdown.',
};

export const PdfViewport: React.FC<PdfViewportProps> = (props) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const panStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  useEffect(() => {
    if (!props.scrollToPageSignal) return;
    const el = pageRefs.current[props.scrollToPageSignal.page - 1];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [props.scrollToPageSignal]);

  const handleScroll = () => {
    if (props.viewMode === 'single') return;
    const container = scrollRef.current;
    if (!container) return;
    const containerTop = container.getBoundingClientRect().top;
    let closestPage = props.currentPage;
    let closestDist = Infinity;

    for (let i = 0; i < props.pageCount; i++) {
      const el = pageRefs.current[i];
      if (!el) continue;
      const dist = Math.abs(el.getBoundingClientRect().top - containerTop - 24);
      if (dist < closestDist) {
        closestDist = dist;
        closestPage = i + 1;
      }
    }
    if (closestPage !== props.currentPage) {
      props.onVisiblePageChange(closestPage);
    }
  };

  const pagesToRender =
    props.viewMode === 'single'
      ? [props.currentPage - 1]
      : Array.from({ length: props.pageCount }, (_, i) => i);

  const activeMatch =
    props.searchMatches.length > 0 ? props.searchMatches[props.activeMatchIndex] : null;
  const activeMatchKey = activeMatch ? `${activeMatch.pageIndex}_${activeMatch.spanIndex}` : null;

  const hint = TOOL_HINTS[props.activeTool];

  return (
    <div className="viewport-container">
      {hint && (
        <div className="tool-hint-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="tool-hint-pill">
              <Info size={13} />
              {props.activeTool.toUpperCase()}
            </span>
            <span>{hint}</span>
          </div>
          <button className="btn btn-sm" onClick={props.onCancelTool}>
            Done (Esc)
          </button>
        </div>
      )}

      {props.findOpen && (
        <FindBar
          query={props.findQuery}
          onQueryChange={props.onFindQueryChange}
          matchCount={props.searchMatches.length}
          activeMatchIndex={props.activeMatchIndex}
          onPrev={props.onFindPrev}
          onNext={props.onFindNext}
          onClose={props.onFindClose}
          searching={props.searching}
        />
      )}

      <div
        ref={scrollRef}
        className={`viewport-scroll ${props.viewMode === 'two-page' ? 'two-page' : ''}`}
        onScroll={handleScroll}
        onMouseDown={(e) => {
          if (props.activeTool !== 'hand' || !scrollRef.current) return;
          panStateRef.current = {
            active: true,
            startX: e.clientX,
            startY: e.clientY,
            scrollLeft: scrollRef.current.scrollLeft,
            scrollTop: scrollRef.current.scrollTop,
          };
        }}
        onMouseMove={(e) => {
          if (!panStateRef.current?.active || !scrollRef.current) return;
          scrollRef.current.scrollLeft =
            panStateRef.current.scrollLeft - (e.clientX - panStateRef.current.startX);
          scrollRef.current.scrollTop =
            panStateRef.current.scrollTop - (e.clientY - panStateRef.current.startY);
        }}
        onMouseUp={() => {
          panStateRef.current = null;
        }}
      >
        {pagesToRender.map((pageIndex) => (
          <PageCanvas
            key={`${props.docVersion}_${pageIndex}`}
            proxy={props.proxy}
            docVersion={props.docVersion}
            pageIndex={pageIndex}
            zoom={props.zoom}
            activeTool={props.activeTool}
            activeStamp={props.activeStamp}
            pendingImageDataUrl={props.pendingImageDataUrl}
            pendingSignatureDataUrl={props.pendingSignatureDataUrl}
            annotations={props.annotations.filter((a) => a.pageIndex === pageIndex)}
            selectedAnnotationId={props.selectedAnnotationId}
            formValues={props.formValues}
            searchMatches={props.searchMatches.filter((m) => m.pageIndex === pageIndex)}
            activeMatchGlobalKey={activeMatchKey}
            onSelectAnnotation={props.onSelectAnnotation}
            onAddAnnotation={props.onAddAnnotation}
            onUpdateAnnotation={props.onUpdateAnnotation}
            onFormValueChange={props.onFormValueChange}
            onConsumePendingAsset={props.onConsumePendingAsset}
            pageRef={(el) => {
              pageRefs.current[pageIndex] = el;
            }}
          />
        ))}
      </div>
    </div>
  );
};
