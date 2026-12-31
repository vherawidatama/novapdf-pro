import React, { useEffect, useRef, useState } from 'react';
import { Signature, Trash2, Upload, X, RotateCcw } from 'lucide-react';
import type { SavedSignature } from '../../types/pdf';
import { createId } from '../../utils/id';

interface SignatureModalProps {
  onClose: () => void;
  onSelectSignature: (dataUrl: string) => void;
}

const STORAGE_KEY = 'novapdf_saved_signatures_v1';

const SCRIPT_FONTS = [
  { label: 'Brush Script', css: "'Brush Script MT', 'Segoe Script', cursive" },
  { label: 'Lucida Handwriting', css: "'Lucida Handwriting', 'Comic Sans MS', cursive" },
  { label: 'Elegant Italic', css: "Georgia, 'Times New Roman', serif" },
];

export const SignatureModal: React.FC<SignatureModalProps> = ({
  onClose,
  onSelectSignature,
}) => {
  const [mode, setMode] = useState<'draw' | 'type' | 'upload'>('draw');
  const [inkColor, setInkColor] = useState('#0f172a');
  const [typedName, setTypedName] = useState('');
  const [fontIdx, setFontIdx] = useState(0);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedSignature[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const hasStrokesRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      // Storage quota
    }
  }, [saved]);

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    hasStrokesRef.current = false;
  };

  const getCanvasPt = (e: React.PointerEvent) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    hasStrokesRef.current = true;
    const pt = getCanvasPt(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPt(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const renderTypedSignatureDataUrl = (): string => {
    const canvas = document.createElement('canvas');
    canvas.width = 560;
    canvas.height = 170;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = inkColor;
    ctx.font = `italic 58px ${SCRIPT_FONTS[fontIdx].css}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(typedName.trim() || 'Signature', canvas.width / 2, canvas.height / 2);
    return canvas.toDataURL('image/png');
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // Knock out near-white pixels for clean transparent stamp
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) {
            d[i + 3] = 0;
          }
        }
        ctx.putImageData(imgData, 0, 0);
        setUploadedUrl(c.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleUseCurrent = () => {
    let dataUrl = '';
    let label = 'Signature';

    if (mode === 'draw') {
      if (!hasStrokesRef.current || !canvasRef.current) return;
      dataUrl = canvasRef.current.toDataURL('image/png');
      label = 'Drawn Signature';
    } else if (mode === 'type') {
      if (!typedName.trim()) return;
      dataUrl = renderTypedSignatureDataUrl();
      label = typedName.trim();
    } else {
      if (!uploadedUrl) return;
      dataUrl = uploadedUrl;
      label = 'Uploaded Signature';
    }

    const entry: SavedSignature = {
      id: createId('savedsig'),
      name: label,
      dataUrl,
      createdAt: new Date().toISOString(),
    };
    setSaved((prev) => [entry, ...prev].slice(0, 8));
    onSelectSignature(dataUrl);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Signature size={17} style={{ color: 'var(--accent)' }} />
            QuickSign — Create or Select Signature
          </h2>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="tab-pills">
            <button
              className={`tab-pill ${mode === 'draw' ? 'active' : ''}`}
              onClick={() => setMode('draw')}
            >
              Draw
            </button>
            <button
              className={`tab-pill ${mode === 'type' ? 'active' : ''}`}
              onClick={() => setMode('type')}
            >
              Type
            </button>
            <button
              className={`tab-pill ${mode === 'upload' ? 'active' : ''}`}
              onClick={() => setMode('upload')}
            >
              Upload Image
            </button>
          </div>

          {mode !== 'upload' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                Ink Color:
              </span>
              {['#0f172a', '#1d4ed8', '#b91c1c'].map((c) => (
                <button
                  key={c}
                  className={`color-swatch ${inkColor === c ? 'selected' : ''}`}
                  style={{ background: c }}
                  onClick={() => setInkColor(c)}
                />
              ))}
              {mode === 'draw' && (
                <button
                  className="btn btn-sm"
                  style={{ marginLeft: 'auto' }}
                  onClick={clearCanvas}
                >
                  <RotateCcw size={12} /> Clear
                </button>
              )}
            </div>
          )}

          {mode === 'draw' && (
            <canvas
              ref={canvasRef}
              width={560}
              height={170}
              className="sig-canvas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
            />
          )}

          {mode === 'type' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                className="input"
                placeholder="Type your full name..."
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
              />
              <div style={{ display: 'flex', gap: 6 }}>
                {SCRIPT_FONTS.map((f, idx) => (
                  <button
                    key={f.label}
                    className={`btn btn-sm ${fontIdx === idx ? 'btn-primary' : ''}`}
                    onClick={() => setFontIdx(idx)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div
                style={{
                  height: 110,
                  borderRadius: 8,
                  border: '1px solid var(--border-strong)',
                  background: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: inkColor,
                  fontSize: 42,
                  fontStyle: 'italic',
                  fontFamily: SCRIPT_FONTS[fontIdx].css,
                }}
              >
                {typedName.trim() || 'Your Signature'}
              </div>
            </div>
          )}

          {mode === 'upload' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label className="btn" style={{ cursor: 'pointer' }}>
                <Upload size={14} /> Choose PNG / JPG Signature Image
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: 'none' }}
                  onChange={handleUploadFile}
                />
              </label>
              {uploadedUrl && (
                <div
                  style={{
                    height: 120,
                    background: '#ffffff',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 8,
                  }}
                >
                  <img
                    src={uploadedUrl}
                    alt="Uploaded signature"
                    style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain' }}
                  />
                </div>
              )}
            </div>
          )}

          {saved.length > 0 && (
            <div>
              <div
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: 'var(--text-secondary)',
                  marginBottom: 6,
                }}
              >
                Saved Signatures (Click to place immediately)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                {saved.map((s) => (
                  <div
                    key={s.id}
                    style={{
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 8,
                      padding: 6,
                      background: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      cursor: 'pointer',
                    }}
                    onClick={() => onSelectSignature(s.dataUrl)}
                  >
                    <img
                      src={s.dataUrl}
                      alt={s.name}
                      style={{ height: 34, flex: 1, objectFit: 'contain' }}
                    />
                    <button
                      className="icon-btn"
                      style={{ width: 22, height: 22, color: '#64748b' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSaved((prev) => prev.filter((item) => item.id !== s.id));
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={handleUseCurrent}>
            Place Signature on PDF
          </button>
        </div>
      </div>
    </div>
  );
};
