import React, { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  LayoutGrid,
  RotateCw,
  RotateCcw,
  Trash2,
  FileOutput,
  FilePlus2,
  X,
  Check,
} from 'lucide-react';
import { renderThumbnailDataUrl } from '../engine/pdfRenderer';

interface PageOrganizerModalProps {
  proxy: PDFDocumentProxy;
  pageCount: number;
  onClose: () => void;
  onApplyReorder: (newOrder: number[]) => Promise<void>;
  onRotatePages: (indices: number[], delta: 90 | -90) => Promise<void>;
  onDeletePages: (indices: number[]) => Promise<void>;
  onExtractPages: (indices: number[]) => Promise<void>;
  onInsertBlankAt: (index: number) => Promise<void>;
}

export const PageOrganizerModal: React.FC<PageOrganizerModalProps> = ({
  proxy,
  pageCount,
  onClose,
  onApplyReorder,
  onRotatePages,
  onDeletePages,
  onExtractPages,
  onInsertBlankAt,
}) => {
  const [order, setOrder] = useState<number[]>(() =>
    Array.from({ length: pageCount }, (_, i) => i)
  );
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setOrder(Array.from({ length: pageCount }, (_, i) => i));
    setSelected(new Set());
  }, [pageCount]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (let p = 1; p <= proxy.numPages; p++) {
        if (cancelled) return;
        try {
          const url = await renderThumbnailDataUrl(proxy, p, 160);
          if (!cancelled) {
            setThumbs((prev) => ({ ...prev, [p - 1]: url }));
          }
        } catch {
          // Ignore thumbnail error
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [proxy]);

  const toggleSelect = (origIdx: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(origIdx)) next.delete(origIdx);
      else next.add(origIdx);
      return next;
    });
  };

  const orderChanged = order.some((val, idx) => val !== idx);
  const selectedList = Array.from(selected).sort((a, b) => a - b);

  const runBusy = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <LayoutGrid size={17} style={{ color: 'var(--accent)' }} />
            Page Organizer ({pageCount} Pages)
          </h2>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {/* Action bar */}
        <div
          style={{
            padding: '10px 18px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
            background: 'var(--bg-sidebar)',
          }}
        >
          <button
            className="btn btn-sm"
            onClick={() =>
              setSelected(
                selected.size === order.length ? new Set() : new Set(order)
              )
            }
          >
            {selected.size === order.length ? 'Deselect All' : 'Select All'}
          </button>
          <button
            className="btn btn-sm"
            disabled={selectedList.length === 0 || busy}
            onClick={() => runBusy(() => onRotatePages(selectedList, -90))}
          >
            <RotateCcw size={13} /> Rotate Left
          </button>
          <button
            className="btn btn-sm"
            disabled={selectedList.length === 0 || busy}
            onClick={() => runBusy(() => onRotatePages(selectedList, 90))}
          >
            <RotateCw size={13} /> Rotate Right
          </button>
          <button
            className="btn btn-sm"
            disabled={selectedList.length === 0 || busy}
            onClick={() => runBusy(() => onExtractPages(selectedList))}
          >
            <FileOutput size={13} /> Extract Selected
          </button>
          <button
            className="btn btn-sm"
            disabled={busy}
            onClick={() =>
              runBusy(() =>
                onInsertBlankAt(
                  selectedList.length > 0 ? selectedList[selectedList.length - 1] + 1 : pageCount
                )
              )
            }
          >
            <FilePlus2 size={13} /> Insert Blank Page
          </button>
          <button
            className="btn btn-sm btn-danger"
            disabled={selectedList.length === 0 || selectedList.length >= pageCount || busy}
            onClick={() => runBusy(() => onDeletePages(selectedList))}
          >
            <Trash2 size={13} /> Delete ({selectedList.length})
          </button>
          <span style={{ marginLeft: 'auto', fontSize: 11.5, color: 'var(--text-muted)' }}>
            Drag cards to reorder · Click to select
          </span>
        </div>

        <div className="modal-body">
          <div className="organizer-grid">
            {order.map((origIdx, pos) => {
              const isSelected = selected.has(origIdx);
              return (
                <div
                  key={`${origIdx}_${pos}`}
                  draggable
                  onDragStart={() => setDragIdx(pos)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx === null || dragIdx === pos) return;
                    const next = [...order];
                    const [moved] = next.splice(dragIdx, 1);
                    next.splice(pos, 0, moved);
                    setOrder(next);
                    setDragIdx(null);
                  }}
                  onClick={() => toggleSelect(origIdx)}
                  className={`thumb-card ${isSelected ? 'active' : ''}`}
                  style={{ marginBottom: 0 }}
                >
                  <div className="thumb-img-wrap" style={{ width: 132, minHeight: 170 }}>
                    {thumbs[origIdx] ? (
                      <img src={thumbs[origIdx]} alt={`Page ${origIdx + 1}`} />
                    ) : (
                      <span style={{ fontSize: 11, color: '#94a3b8' }}>Page {origIdx + 1}</span>
                    )}
                  </div>
                  <span className="thumb-label">
                    Page {pos + 1}
                    {origIdx !== pos ? ` (was ${origIdx + 1})` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Close
          </button>
          {orderChanged && (
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={() =>
                runBusy(async () => {
                  await onApplyReorder(order);
                  onClose();
                })
              }
            >
              <Check size={14} /> Apply New Page Order
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
