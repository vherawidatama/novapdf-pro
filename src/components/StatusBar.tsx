import React, { useState, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Sun,
  Moon,
  BookOpen,
  File,
  Rows3,
  Maximize2,
} from 'lucide-react';
import type { ToolMode, ViewMode } from '../types/pdf';

interface StatusBarProps {
  hasDoc: boolean;
  currentPage: number;
  pageCount: number;
  zoom: number;
  viewMode: ViewMode;
  activeTool: ToolMode;
  theme: 'light' | 'dark';
  fileSizeText: string;
  onJumpToPage: (page: number) => void;
  onZoomChange: (zoom: number) => void;
  onFitWidth: () => void;
  onViewModeChange: (mode: ViewMode) => void;
  onToggleTheme: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  hasDoc,
  currentPage,
  pageCount,
  zoom,
  viewMode,
  activeTool,
  theme,
  fileSizeText,
  onJumpToPage,
  onZoomChange,
  onFitWidth,
  onViewModeChange,
  onToggleTheme,
}) => {
  const [pageInput, setPageInput] = useState(String(currentPage));

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  const commitPage = () => {
    const num = parseInt(pageInput, 10);
    if (!Number.isNaN(num) && num >= 1 && num <= pageCount) {
      onJumpToPage(num);
    } else {
      setPageInput(String(currentPage));
    }
  };

  return (
    <footer className="statusbar">
      <div className="statusbar-group">
        {hasDoc ? (
          <>
            <button
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              disabled={currentPage <= 1}
              onClick={() => onJumpToPage(currentPage - 1)}
              title="Previous Page"
            >
              <ChevronLeft size={14} />
            </button>
            <input
              className="page-jump-input"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={commitPage}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitPage();
              }}
              aria-label="Current Page"
            />
            <span>/ {pageCount}</span>
            <button
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              disabled={currentPage >= pageCount}
              onClick={() => onJumpToPage(currentPage + 1)}
              title="Next Page"
            >
              <ChevronRight size={14} />
            </button>
            <span style={{ opacity: 0.4 }}>|</span>
            <span>{fileSizeText}</span>
            <span style={{ opacity: 0.4 }}>|</span>
            <span>Tool: {activeTool}</span>
          </>
        ) : (
          <span>Ready — NovaPDF Pro Windows Suite</span>
        )}
      </div>

      <div className="statusbar-group">
        {hasDoc && (
          <>
            <button
              className={`icon-btn ${viewMode === 'continuous' ? 'active' : ''}`}
              style={{ width: 22, height: 22 }}
              title="Continuous Scroll"
              onClick={() => onViewModeChange('continuous')}
            >
              <Rows3 size={13} />
            </button>
            <button
              className={`icon-btn ${viewMode === 'single' ? 'active' : ''}`}
              style={{ width: 22, height: 22 }}
              title="Single Page"
              onClick={() => onViewModeChange('single')}
            >
              <File size={13} />
            </button>
            <button
              className={`icon-btn ${viewMode === 'two-page' ? 'active' : ''}`}
              style={{ width: 22, height: 22 }}
              title="Two-Page Spread"
              onClick={() => onViewModeChange('two-page')}
            >
              <BookOpen size={13} />
            </button>

            <span style={{ opacity: 0.4 }}>|</span>

            <button
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              title="Fit Width"
              onClick={onFitWidth}
            >
              <Maximize2 size={13} />
            </button>
            <button
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              title="Zoom Out (Ctrl+-)"
              onClick={() => onZoomChange(Math.max(0.25, +(zoom - 0.15).toFixed(2)))}
            >
              <ZoomOut size={13} />
            </button>
            <input
              type="range"
              className="zoom-slider"
              min={25}
              max={300}
              step={5}
              value={Math.round(zoom * 100)}
              onChange={(e) => onZoomChange(Number(e.target.value) / 100)}
              aria-label="Zoom Percentage"
            />
            <button
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              title="Zoom In (Ctrl++)"
              onClick={() => onZoomChange(Math.min(3.0, +(zoom + 0.15).toFixed(2)))}
            >
              <ZoomIn size={13} />
            </button>
            <span style={{ minWidth: 38, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
              {Math.round(zoom * 100)}%
            </span>
            <span style={{ opacity: 0.4 }}>|</span>
          </>
        )}

        <button
          className="icon-btn"
          style={{ width: 22, height: 22 }}
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Switch to Dark Theme' : 'Switch to Light Theme'}
        >
          {theme === 'light' ? <Moon size={13} /> : <Sun size={13} />}
        </button>
      </div>
    </footer>
  );
};
