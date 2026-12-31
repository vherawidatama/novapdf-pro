import React, { useState } from 'react';
import {
  FolderOpen,
  FilePlus2,
  Combine,
  FileText,
  Images,
  ScanText,
  Sparkles,
  Upload,
  Clock,
} from 'lucide-react';
import type { RecentFileEntry } from '../types/pdf';

interface WelcomeScreenProps {
  recentFiles: RecentFileEntry[];
  onOpenFile: () => void;
  onNewBlank: () => void;
  onLoadSample: () => void;
  onMergePdfs: () => void;
  onImagesToPdf: () => void;
  onOfficeToPdf: () => void;
  onOpenRecent: (entry: RecentFileEntry) => void;
  onDropFiles: (files: File[]) => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  recentFiles,
  onOpenFile,
  onNewBlank,
  onLoadSample,
  onMergePdfs,
  onImagesToPdf,
  onOfficeToPdf,
  onOpenRecent,
  onDropFiles,
}) => {
  const [dragging, setDragging] = useState(false);

  return (
    <main className="welcome-screen">
      <div className="welcome-card">
        <div className="welcome-hero">
          <div className="welcome-hero-left">
            <img src="./icon.png" alt="NovaPDF Pro" />
            <div>
              <h1>NovaPDF Pro</h1>
              <p>
                Complete Windows PDF suite — view, edit text, annotate, sign, organize pages,
                convert Office files, run OCR, and encrypt with AES-256.
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
            <button className="btn btn-primary" onClick={onOpenFile}>
              <FolderOpen size={15} />
              Open PDF
            </button>
            <button className="btn" onClick={onLoadSample}>
              <Sparkles size={15} />
              Try Sample PDF
            </button>
          </div>
        </div>

        <div
          className={`welcome-dropzone ${dragging ? 'dragging' : ''}`}
          onClick={onOpenFile}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const files = Array.from(e.dataTransfer.files || []);
            if (files.length > 0) onDropFiles(files);
          }}
        >
          <Upload size={26} style={{ color: 'var(--accent)', marginBottom: 8 }} />
          <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>
            Drop PDF, Word (.docx), Excel (.xlsx), or Images here
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Or click anywhere in this area to browse files from your computer
          </div>
        </div>

        <div className="welcome-actions-grid">
          <button className="welcome-action-tile" onClick={onNewBlank}>
            <div className="welcome-action-icon">
              <FilePlus2 size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 3 }}>Create Blank PDF</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                Start from an empty A4 canvas to type, draw, or build forms.
              </div>
            </div>
          </button>

          <button className="welcome-action-tile" onClick={onMergePdfs}>
            <div className="welcome-action-icon">
              <Combine size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 3 }}>Combine / Merge PDFs</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                Join multiple PDF documents into one organized file.
              </div>
            </div>
          </button>

          <button className="welcome-action-tile" onClick={onOfficeToPdf}>
            <div className="welcome-action-icon">
              <FileText size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 3 }}>Word / Excel to PDF</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                Convert .docx, .xlsx, .csv, HTML, or text straight to PDF.
              </div>
            </div>
          </button>

          <button className="welcome-action-tile" onClick={onImagesToPdf}>
            <div className="welcome-action-icon">
              <Images size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 3 }}>Images to PDF</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                Turn PNG, JPG, or WebP scans into a multi-page PDF.
              </div>
            </div>
          </button>

          <button className="welcome-action-tile" onClick={onLoadSample}>
            <div className="welcome-action-icon">
              <ScanText size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 3 }}>Interactive Demo &amp; Forms</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                Open our 3-page report with live tables, redaction &amp; AcroForms.
              </div>
            </div>
          </button>

          <button className="welcome-action-tile" onClick={onOpenFile}>
            <div className="welcome-action-icon">
              <FolderOpen size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 3 }}>Open Protected PDF</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                Unlock password-encrypted PDFs or encrypt with AES-256.
              </div>
            </div>
          </button>
        </div>

        {recentFiles.length > 0 && (
          <div
            style={{
              background: 'var(--bg-panel)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 10,
              padding: '12px 16px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--text-secondary)',
                marginBottom: 8,
              }}
            >
              <Clock size={14} />
              <span>Recent Documents</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {recentFiles.slice(0, 6).map((rf, idx) => (
                <button
                  key={`${rf.name}_${idx}`}
                  className="file-menu-item"
                  onClick={() => onOpenRecent(rf)}
                >
                  <FileText size={14} style={{ color: 'var(--accent)' }} />
                  <span style={{ fontWeight: 500 }}>{rf.name}</span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 8 }}>
                    {rf.pageCount} pages
                  </span>
                  <span className="file-menu-shortcut">
                    {new Date(rf.openedAt).toLocaleDateString()}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
};
