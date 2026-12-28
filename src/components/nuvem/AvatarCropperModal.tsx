import React, { useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

interface AvatarCropperModalProps {
  open: boolean;
  file: File | null;
  onClose: () => void;
  onConfirm: (dataUrl: string) => Promise<void>;
}

const CROP_SIZE = 260;

export const AvatarCropperModal: React.FC<AvatarCropperModalProps> = ({
  open,
  file,
  onClose,
  onConfirm,
}) => {
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open || !file) return;
    const url = URL.createObjectURL(file);
    setImgUrl(url);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    const img = new Image();
    img.onload = () => setImgEl(img);
    img.src = url;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [open, file]);

  useEffect(() => {
    if (!open || !imgEl || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, CROP_SIZE, CROP_SIZE);

    const baseScale = Math.max(CROP_SIZE / imgEl.width, CROP_SIZE / imgEl.height);
    const scale = baseScale * zoom;
    const drawW = imgEl.width * scale;
    const drawH = imgEl.height * scale;
    const drawX = (CROP_SIZE - drawW) / 2 + offset.x;
    const drawY = (CROP_SIZE - drawH) / 2 + offset.y;

    ctx.drawImage(imgEl, drawX, drawY, drawW, drawH);
  }, [open, imgEl, zoom, offset]);

  if (!open || !imgUrl) return null;

  const handleSave = async () => {
    if (!imgEl) return;
    setSaving(true);
    try {
      const out = document.createElement('canvas');
      const outSize = 320;
      out.width = outSize;
      out.height = outSize;
      const ctx = out.getContext('2d');
      if (!ctx) return;

      const ratio = outSize / CROP_SIZE;
      const baseScale = Math.max(CROP_SIZE / imgEl.width, CROP_SIZE / imgEl.height);
      const scale = baseScale * zoom * ratio;
      const drawW = imgEl.width * scale;
      const drawH = imgEl.height * scale;
      const drawX = (outSize - drawW) / 2 + offset.x * ratio;
      const drawY = (outSize - drawH) / 2 + offset.y * ratio;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outSize, outSize);
      ctx.drawImage(imgEl, drawX, drawY, drawW, drawH);
      const dataUrl = out.toDataURL('image/jpeg', 0.86);
      await onConfirm(dataUrl);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Ajustar foto de perfil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl overflow-hidden animate-sheet-up shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
        }}
      >
        <div
          className="px-5 py-3.5 flex items-center justify-between"
          style={{ borderBottom: '1px solid var(--border-color)' }}
        >
          <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
            Ajustar foto de perfil
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 flex flex-col items-center gap-5">
          <p className="text-xs text-center" style={{ color: 'var(--text-muted)' }}>
            Arraste a imagem para enquadrar e ajuste o zoom abaixo.
          </p>

          <div
            className="relative rounded-full overflow-hidden touch-none select-none cursor-grab active:cursor-grabbing shadow-md"
            style={{
              width: CROP_SIZE,
              height: CROP_SIZE,
              border: '3px solid var(--accent)',
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              draggingRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: offset.x,
                origY: offset.y,
              };
            }}
            onPointerMove={(e) => {
              if (!draggingRef.current) return;
              const dx = e.clientX - draggingRef.current.startX;
              const dy = e.clientY - draggingRef.current.startY;
              setOffset({
                x: Math.max(-180, Math.min(180, draggingRef.current.origX + dx)),
                y: Math.max(-180, Math.min(180, draggingRef.current.origY + dy)),
              });
            }}
            onPointerUp={() => {
              draggingRef.current = null;
            }}
            onPointerCancel={() => {
              draggingRef.current = null;
            }}
          >
            <canvas ref={canvasRef} width={CROP_SIZE} height={CROP_SIZE} className="w-full h-full block" />
          </div>

          <div className="w-full flex items-center gap-3">
            <ZoomOut size={18} style={{ color: 'var(--text-muted)' }} />
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              aria-label="Zoom da foto"
              className="flex-1 accent-[var(--accent)]"
            />
            <ZoomIn size={18} style={{ color: 'var(--text-muted)' }} />
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setOffset({ x: 0, y: 0 });
              }}
              aria-label="Centralizar foto"
              className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <RotateCcw size={16} />
            </button>
          </div>
        </div>

        <div
          className="px-5 py-3.5 pb-safe flex items-center justify-end gap-2.5"
          style={{ borderTop: '1px solid var(--border-color)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-4 rounded-xl text-sm font-medium hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="h-11 px-5 rounded-xl text-sm font-semibold btn-accent flex items-center gap-2 disabled:opacity-60"
          >
            <Check size={17} />
            <span>{saving ? 'Salvando...' : 'Usar esta foto'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
