import type { ImageFilterId, TextureOverlayId } from '../types/app';

export interface ImageFilterPreset {
  id: ImageFilterId;
  label: string;
  cssFilter: string;
}

export interface TextureOverlayPreset {
  id: TextureOverlayId;
  label: string;
}

export const IMAGE_FILTERS: ImageFilterPreset[] = [
  { id: 'original', label: 'Original', cssFilter: 'none' },
  {
    id: 'clarendon',
    label: 'Clarendon',
    cssFilter: 'contrast(118%) saturate(126%) brightness(103%)',
  },
  {
    id: 'gingham',
    label: 'Gingham',
    cssFilter: 'brightness(105%) hue-rotate(-8deg) saturate(85%) contrast(94%)',
  },
  {
    id: 'lofi',
    label: 'Lo-Fi',
    cssFilter: 'saturate(132%) contrast(125%) brightness(97%)',
  },
  {
    id: 'valencia',
    label: 'Valencia',
    cssFilter: 'contrast(106%) brightness(106%) sepia(14%) saturate(112%)',
  },
  {
    id: 'warm',
    label: 'Solar',
    cssFilter: 'sepia(22%) saturate(125%) brightness(104%)',
  },
  {
    id: 'vivid',
    label: 'Vibrante',
    cssFilter: 'saturate(140%) contrast(108%) brightness(104%)',
  },
  {
    id: 'cinema',
    label: 'Cinema',
    cssFilter: 'contrast(116%) saturate(112%) brightness(94%) hue-rotate(-6deg)',
  },
  {
    id: 'cool',
    label: 'Polaroid',
    cssFilter: 'contrast(96%) brightness(105%) saturate(88%) hue-rotate(8deg)',
  },
  {
    id: 'matte',
    label: 'Fosco',
    cssFilter: 'contrast(88%) brightness(106%) saturate(85%)',
  },
  {
    id: 'sepia',
    label: 'Editorial',
    cssFilter: 'sepia(38%) contrast(106%) saturate(92%) brightness(102%)',
  },
  {
    id: 'noir',
    label: 'Noir P&B',
    cssFilter: 'grayscale(100%) contrast(120%) brightness(96%)',
  },
];

export const TEXTURE_OVERLAYS: TextureOverlayPreset[] = [
  { id: 'none', label: 'Sem textura' },
  { id: 'grain', label: 'Grão 35mm' },
  { id: 'vignette', label: 'Vinheta' },
  { id: 'lightleak', label: 'Luz quente' },
  { id: 'dust', label: 'Poeira retrô' },
  { id: 'frame', label: 'Moldura fina' },
];

export function getCssFilter(filterId: ImageFilterId): string {
  return IMAGE_FILTERS.find((f) => f.id === filterId)?.cssFilter ?? 'none';
}

export interface CanvasRenderOptions {
  filterId: ImageFilterId;
  textureId?: TextureOverlayId;
  brightness?: number;
  contrast?: number;
  saturation?: number;
  zoom?: number;
  panX?: number; // -0.5..0.5
  panY?: number; // -0.5..0.5
  aspectRatio?: number; // target w/h, e.g. 1, 0.8, 1.91 (omit for natural)
}

function paintTextureOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  textureId: TextureOverlayId
): void {
  if (textureId === 'none') return;

  if (textureId === 'vignette') {
    const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.72);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.48)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (textureId === 'lightleak') {
    const grad = ctx.createLinearGradient(0, 0, w * 0.78, h * 0.7);
    grad.addColorStop(0, 'rgba(255, 110, 80, 0.32)');
    grad.addColorStop(0.45, 'rgba(255, 190, 90, 0.14)');
    grad.addColorStop(1, 'rgba(124, 92, 255, 0)');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return;
  }

  if (textureId === 'grain') {
    ctx.save();
    for (let i = 0; i < 1800; i += 1) {
      const rx = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      const ry = (Math.sin(i * 78.233) * 24634.6345) % 1;
      const px = Math.abs(rx) * w;
      const py = Math.abs(ry) * h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(px, py, 2, 2);
    }
    ctx.restore();
    return;
  }

  if (textureId === 'dust') {
    ctx.save();
    for (let i = 0; i < 160; i += 1) {
      const rx = Math.abs((Math.sin(i * 45.123) * 9812.31) % 1) * w;
      const ry = Math.abs((Math.sin(i * 91.771) * 5412.71) % 1) * h;
      const radius = (i % 3) + 0.8;
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(rx, ry, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (textureId === 'frame') {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = Math.max(12, Math.round(Math.min(w, h) * 0.032));
    ctx.strokeRect(
      ctx.lineWidth / 2,
      ctx.lineWidth / 2,
      w - ctx.lineWidth,
      h - ctx.lineWidth
    );
    ctx.restore();
  }
}

/**
 * Renders an image dataUrl with filter, brightness/contrast/saturation, zoom, pan, aspect ratio, and texture overlay.
 */
export async function applyFilterToImageDataUrl(
  srcUrl: string,
  filterOrOptions: ImageFilterId | CanvasRenderOptions,
  brightnessArg = 100,
  contrastArg = 100
): Promise<string> {
  const opts: CanvasRenderOptions =
    typeof filterOrOptions === 'string'
      ? {
          filterId: filterOrOptions,
          brightness: brightnessArg,
          contrast: contrastArg,
          saturation: 100,
          textureId: 'none',
          zoom: 1,
          panX: 0,
          panY: 0,
        }
      : filterOrOptions;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const natW = img.naturalWidth || 800;
      const natH = img.naturalHeight || 800;
      const targetAspect = opts.aspectRatio || natW / natH;

      const maxDim = 1280;
      let outW = maxDim;
      let outH = Math.round(maxDim / targetAspect);
      if (outH > maxDim) {
        outH = maxDim;
        outW = Math.round(maxDim * targetAspect);
      }

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(160, outW);
      canvas.height = Math.max(160, outH);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(srcUrl);
        return;
      }

      const preset = getCssFilter(opts.filterId);
      const b = opts.brightness ?? 100;
      const c = opts.contrast ?? 100;
      const s = opts.saturation ?? 100;
      const custom = `brightness(${b}%) contrast(${c}%) saturate(${s}%)`;
      ctx.filter = preset === 'none' ? custom : `${preset} ${custom}`;

      const zoom = Math.max(1, Math.min(3, opts.zoom ?? 1));
      const coverScale = Math.max(canvas.width / natW, canvas.height / natH) * zoom;
      const drawW = natW * coverScale;
      const drawH = natH * coverScale;
      const maxOffsetX = Math.max(0, (drawW - canvas.width) / 2);
      const maxOffsetY = Math.max(0, (drawH - canvas.height) / 2);
      const dx = (canvas.width - drawW) / 2 + (opts.panX ?? 0) * maxOffsetX * 2;
      const dy = (canvas.height - drawH) / 2 + (opts.panY ?? 0) * maxOffsetY * 2;

      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, dx, dy, drawW, drawH);

      ctx.filter = 'none';
      if (opts.textureId && opts.textureId !== 'none') {
        paintTextureOverlay(ctx, canvas.width, canvas.height, opts.textureId);
      }

      resolve(canvas.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => resolve(srcUrl);
    img.src = srcUrl;
  });
}
