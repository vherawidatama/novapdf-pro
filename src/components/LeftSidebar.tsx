import React, { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  FileText,
  Bookmark,
  MessageSquare,
  Info,
  RotateCw,
  Trash2,
  PanelLeftClose,
  Lock,
  Unlock,
} from 'lucide-react';
import type {
  DocumentMetadata,
  PdfAnnotation,
  PdfOutlineItem,
  SidebarTabId,
} from '../types/pdf';
import { renderThumbnailDataUrl } from '../engine/pdfRenderer';
import { formatBytes } from '../utils/id';

interface LeftSidebarProps {
  proxy: PDFDocumentProxy | null;
  docVersion: number;
  pageCount: number;
  currentPage: number;
  outline: PdfOutlineItem[];
  annotations: PdfAnnotation[];
  metadata: DocumentMetadata;
  activeTab: SidebarTabId | null;
  onSelectTab: (tab: SidebarTabId | null) => void;
  onJumpToPage: (page: number) => void;
  onReorderPages: (fromIndex: number, toIndex: number) => void;
  onRotateSinglePage: (pageIndex: number) => void;
  onDeleteSinglePage: (pageIndex: number) => void;
  onSelectAnnotation: (ann: PdfAnnotation) => void;
  onDeleteAnnotation: (id: string) => void;
  onOpenPropertiesModal: () => void;
}

const OutlineBranch: React.FC<{
  items: PdfOutlineItem[];
  depth?: number;
  onJump: (page: number) => void;
}> = ({ items, depth = 0, onJump }) => (
  <div>
    {items.map((item, idx) => (
      <div key={`${item.title}_${idx}`}>
        <button
          className="file-menu-item"
          style={{ paddingLeft: 8 + depth * 14, fontSize: 12 }}
          onClick={() => {
            if (item.pageIndex !== null) onJump(item.pageIndex + 1);
          }}
        >
          <Bookmark size={12} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              flex: 1,
            }}
          >
            {item.title}
          </span>
          {item.pageIndex !== null && (
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {item.pageIndex + 1}
            </span>
          )}
        </button>
        {item.children.length > 0 && (
          <OutlineBranch items={item.children} depth={depth + 1} onJump={onJump} />
        )}
      </div>
    ))}
  </div>
);

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  proxy,
  docVersion,
  pageCount,
  currentPage,
  outline,
  annotations,
  metadata,
  activeTab,
  onSelectTab,
  onJumpToPage,
  onReorderPages,
  onRotateSinglePage,
  onDeleteSinglePage,
  onSelectAnnotation,
  onDeleteAnnotation,
  onOpenPropertiesModal,
}) => {
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setThumbs({});
    if (!proxy || activeTab !== 'thumbnails') return;

    (async () => {
      for (let p = 1; p <= proxy.numPages; p++) {
        if (cancelled) return;
        try {
          const url = await renderThumbnailDataUrl(proxy, p, 148);
          if (!cancelled) {
            setThumbs((prev) => ({ ...prev, [p]: url }));
          }
        } catch {
          // Skip failed page thumbnail
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [proxy, docVersion, activeTab]);

  const toggleTab = (tab: SidebarTabId) => {
    onSelectTab(activeTab === tab ? null : tab);
  };

  return (
    <>
      <nav className="sidebar-rail" aria-label="Document Navigation">
        <button
          className={`icon-btn ${activeTab === 'thumbnails' ? 'active' : ''}`}
          title="Page Thumbnails"
          onClick={() => toggleTab('thumbnails')}
        >
          <FileText size={16} />
        </button>
        <button
          className={`icon-btn ${activeTab === 'bookmarks' ? 'active' : ''}`}
          title="Bookmarks / Outline"
          onClick={() => toggleTab('bookmarks')}
        >
          <Bookmark size={16} />
        </button>
        <button
          className={`icon-btn ${activeTab === 'comments' ? 'active' : ''}`}
          title="Comments & Annotations"
          onClick={() => toggleTab('comments')}
        >
          <MessageSquare size={16} />
        </button>
        <button
          className={`icon-btn ${activeTab === 'info' ? 'active' : ''}`}
          title="Document Properties"
          onClick={() => toggleTab('info')}
        >
          <Info size={16} />
        </button>
      </nav>

      {activeTab && (
        <aside className="sidebar-pane">
          <div className="sidebar-header">
            <span>
              {activeTab === 'thumbnails' && `Pages (${pageCount})`}
              {activeTab === 'bookmarks' && 'Bookmarks'}
              {activeTab === 'comments' && `Annotations (${annotations.length})`}
              {activeTab === 'info' && 'Document Info'}
            </span>
            <button
              className="icon-btn"
              style={{ width: 24, height: 24 }}
              onClick={() => onSelectTab(null)}
              title="Collapse Panel"
            >
              <PanelLeftClose size={14} />
            </button>
          </div>

          <div className="sidebar-content">
            {activeTab === 'thumbnails' && (
              <div>
                <div
                  style={{
                    fontSize: 11,
                    color: 'var(--text-muted)',
                    marginBottom: 8,
                    textAlign: 'center',
                  }}
                >
                  Drag thumbnails to reorder pages
                </div>
                {Array.from({ length: pageCount }, (_, idx) => {
                  const pageNum = idx + 1;
                  return (
                    <div
                      key={pageNum}
                      draggable
                      onDragStart={() => setDragFrom(idx)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOver(idx);
                      }}
                      onDragLeave={() => setDragOver(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragFrom !== null && dragFrom !== idx) {
                          onReorderPages(dragFrom, idx);
                        }
                        setDragFrom(null);
                        setDragOver(null);
                      }}
                      className={`thumb-card ${currentPage === pageNum ? 'active' : ''} ${
                        dragOver === idx ? 'drag-over' : ''
                      }`}
                      onClick={() => onJumpToPage(pageNum)}
                    >
                      <div className="thumb-actions">
                        <button
                          className="icon-btn"
                          style={{ width: 22, height: 22 }}
                          title="Rotate 90° Right"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRotateSinglePage(idx);
                          }}
                        >
                          <RotateCw size={12} />
                        </button>
                        <button
                          className="icon-btn"
                          style={{ width: 22, height: 22 }}
                          title="Delete Page"
                          disabled={pageCount <= 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteSinglePage(idx);
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                      <div className="thumb-img-wrap">
                        {thumbs[pageNum] ? (
                          <img src={thumbs[pageNum]} alt={`Page ${pageNum}`} />
                        ) : (
                          <span style={{ fontSize: 11, color: '#94a3b8' }}>Page {pageNum}</span>
                        )}
                      </div>
                      <span className="thumb-label">Page {pageNum}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {activeTab === 'bookmarks' && (
              <div>
                {outline.length === 0 ? (
                  <div
                    style={{
                      padding: 16,
                      textAlign: 'center',
                      color: 'var(--text-muted)',
                      fontSize: 12,
                    }}
                  >
                    This PDF has no embedded outline bookmarks.
                  </div>
                ) : (
                  <OutlineBranch items={outline} onJump={onJumpToPage} />
                )}
              </div>
            )}

            {activeTab === 'comments' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {annotations.length === 0 ? (
                  <div
                    style={{
                      padding: 16,
                      textAlign: 'center',
                      color: 'var(--text-muted)',
                      fontSize: 12,
                    }}
                  >
                    No annotations yet. Use Review, Edit, or Forms tools to mark up the PDF.
                  </div>
                ) : (
                  annotations.map((ann) => (
                    <div
                      key={ann.id}
                      style={{
                        padding: '9px 10px',
                        borderRadius: 7,
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--bg-panel)',
                        cursor: 'pointer',
                      }}
                      onClick={() => onSelectAnnotation(ann)}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: 4,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            color: 'var(--accent)',
                          }}
                        >
                          {ann.type} · P{ann.pageIndex + 1}
                        </span>
                        <button
                          className="icon-btn"
                          style={{ width: 20, height: 20 }}
                          title="Delete annotation"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteAnnotation(ann.id);
                          }}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {ann.text || ann.stampLabel || ann.fieldName || '(Graphic / Markup)'}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'info' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <div className="info-kv">
                    <span>Pages</span>
                    <span>{metadata.pageCount}</span>
                  </div>
                  <div className="info-kv">
                    <span>File Size</span>
                    <span>{formatBytes(metadata.fileSize)}</span>
                  </div>
                  <div className="info-kv">
                    <span>Security</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {metadata.isEncrypted ? (
                        <>
                          <Lock size={12} style={{ color: 'var(--warning)' }} /> Encrypted
                        </>
                      ) : (
                        <>
                          <Unlock size={12} style={{ color: 'var(--success)' }} /> Unlocked
                        </>
                      )}
                    </span>
                  </div>
                  <div className="info-kv">
                    <span>Title</span>
                    <span>{metadata.title || '—'}</span>
                  </div>
                  <div className="info-kv">
                    <span>Author</span>
                    <span>{metadata.author || '—'}</span>
                  </div>
                  <div className="info-kv">
                    <span>Subject</span>
                    <span>{metadata.subject || '—'}</span>
                  </div>
                  <div className="info-kv">
                    <span>Creator</span>
                    <span>{metadata.creator || '—'}</span>
                  </div>
                </div>
                <button className="btn btn-sm" onClick={onOpenPropertiesModal}>
                  Edit Properties...
                </button>
              </div>
            )}
          </div>
        </aside>
      )}
    </>
  );
};
