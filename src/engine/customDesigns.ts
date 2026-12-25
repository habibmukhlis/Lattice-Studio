import { decodeBrailleToField } from './brailleLibrary';
import { CustomDesign, CustomFieldData } from './types';

export const DESIGN_IMPORT_ACCEPT = 'image/*,.svg,.txt,text/plain';

const STORAGE_KEY = 'lattice_studio_custom_designs_v1';

/** Converts an uploaded filename into a tidy display title */
export function cleanImportName(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!base) return 'Imported Design';
  return base.slice(0, 48);
}

/** Checks whether a file should be parsed as plain text / Braille pattern */
export function isBrailleTextFile(filename: string, mimeType = ''): boolean {
  return /\.txt$/i.test(filename) || mimeType.toLowerCase().startsWith('text/plain');
}

/** Checks whether text contains Unicode Braille dot characters (U+2800..U+28FF) */
export function containsBrailleChars(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x2800 && code <= 0x28ff) return true;
  }
  return false;
}

/** Draws a CustomFieldData buffer into a centered white-bg / dark-ink PNG data URL */
export function fieldToPreviewDataUrl(field: CustomFieldData, size = 224): string {
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const ctx = off.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  const imgData = ctx.createImageData(size, size);
  const pad = size * 0.06;
  const inner = size - pad * 2;
  const scale = Math.min(inner / Math.max(1, field.width), inner / Math.max(1, field.height));
  const drawW = field.width * scale;
  const drawH = field.height * scale;
  const offX = (size - drawW) * 0.5;
  const offY = (size - drawH) * 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const sx = (x - offX) / scale;
      const sy = (y - offY) / scale;
      let ink = 0;
      if (sx >= 0 && sx < field.width && sy >= 0 && sy < field.height) {
        const fx = Math.min(field.width - 1, Math.floor(sx));
        const fy = Math.min(field.height - 1, Math.floor(sy));
        ink = field.values[fy * field.width + fx];
      }
      const shade = Math.round(255 * (1 - ink * 0.92));
      imgData.data[idx] = shade;
      imgData.data[idx + 1] = shade;
      imgData.data[idx + 2] = shade;
      imgData.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return off.toDataURL('image/png');
}

/** Scales an image/SVG proportionally into a white-background square canvas data URL */
export function imageToNormalizedDataUrl(img: HTMLImageElement, size = 224): string {
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const ctx = off.getContext('2d');
  if (!ctx) return '';

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  const natW = Math.max(1, img.naturalWidth || img.width || size);
  const natH = Math.max(1, img.naturalHeight || img.height || size);
  const pad = size * 0.06;
  const inner = size - pad * 2;
  const scale = Math.min(inner / natW, inner / natH);
  const dw = natW * scale;
  const dh = natH * scale;
  ctx.drawImage(img, (size - dw) * 0.5, (size - dh) * 0.5, dw, dh);
  return off.toDataURL('image/png');
}

export type ImportedDesignAsset =
  | {
      kind: 'braille';
      design: CustomDesign;
      field: CustomFieldData;
      brailleText: string;
    }
  | {
      kind: 'image';
      design: CustomDesign;
      image: HTMLImageElement;
      label: string;
    };

/**
 * Unified local importer for images (PNG/JPG/WebP), vector drawings (SVG),
 * and Unicode Braille .txt pattern files. Purely client-side (zero AI).
 */
export async function importFileToCustomDesign(file: File): Promise<ImportedDesignAsset> {
  const name = cleanImportName(file.name);
  const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  if (isBrailleTextFile(file.name, file.type)) {
    const rawText = (await file.text()).replace(/\r\n/g, '\n').trimEnd();
    if (!containsBrailleChars(rawText)) {
      throw new Error('This .txt file does not contain Braille dot characters.');
    }
    const field = decodeBrailleToField(rawText, name);
    const dataUrl = fieldToPreviewDataUrl(field, 224);
    const design: CustomDesign = {
      id,
      name,
      createdAt: Date.now(),
      dataUrl,
      width: 224,
      height: 224,
      kind: 'braille',
      brailleText: rawText,
    };
    return { kind: 'braille', design, field, brailleText: rawText };
  }

  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not read that image or drawing file.'));
      img.src = url;
    });
    const dataUrl = imageToNormalizedDataUrl(image, 224);
    const design: CustomDesign = {
      id,
      name,
      createdAt: Date.now(),
      dataUrl,
      width: 224,
      height: 224,
      kind: 'image',
    };
    return { kind: 'image', design, image, label: name };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function loadCustomDesigns(): CustomDesign[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomDesign =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.dataUrl === 'string' &&
        item.dataUrl.startsWith('data:image/') &&
        (item.kind === undefined ||
          item.kind === 'sketch' ||
          item.kind === 'image' ||
          item.kind === 'braille') &&
        (item.brailleText === undefined || typeof item.brailleText === 'string')
    );
  } catch {
    return [];
  }
}

export function saveCustomDesigns(designs: CustomDesign[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(designs));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

/** Shared crisp tone-and-edge sharpener turning sketch pixels into clean dot-matrix density */
function sharpenInkBuffer(raw: Uint8ClampedArray, size: number): Float32Array<ArrayBuffer> {
  const base = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const r = raw[i * 4];
    const g = raw[i * 4 + 1];
    const b = raw[i * 4 + 2];
    const a = raw[i * 4 + 3] / 255;
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const darkness = (1 - lum) * a;
    base[i] = darkness < 0.045 ? 0 : Math.min(1, Math.pow(darkness, 0.82) * 1.18);
  }

  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const c = base[idx];
      if (x === 0 || y === 0 || x === size - 1 || y === size - 1) {
        out[idx] = c;
        continue;
      }
      const blur = (base[idx - 1] + base[idx + 1] + base[idx - size] + base[idx + size]) * 0.25;
      const crisp = c + (c - blur) * 0.52;
      out[idx] = crisp < 0.05 ? 0 : Math.min(1, crisp);
    }
  }
  return out;
}

/**
 * Decodes a canvas element (from the Draw tab) directly into a crisp
 * CustomFieldData density buffer (dark ink = dense particles).
 */
export function canvasToCustomField(
  canvas: HTMLCanvasElement,
  label: string,
  targetSize = 192
): CustomFieldData {
  const off = document.createElement('canvas');
  off.width = targetSize;
  off.height = targetSize;
  const ctx = off.getContext('2d');
  let values = new Float32Array(targetSize * targetSize);

  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetSize, targetSize);
    ctx.drawImage(canvas, 0, 0, targetSize, targetSize);
    const data = ctx.getImageData(0, 0, targetSize, targetSize).data;
    values = sharpenInkBuffer(data, targetSize);
  }

  return { width: targetSize, height: targetSize, values, label };
}

/** Loads a saved CustomDesign (sketch, image, or Braille .txt) into a CustomFieldData buffer */
export function decodeCustomDesignDataUrl(design: CustomDesign): Promise<CustomFieldData> {
  if (design.kind === 'braille' && design.brailleText) {
    return Promise.resolve(decodeBrailleToField(design.brailleText, design.name));
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const size = 192;
      const off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      const ctx = off.getContext('2d');
      let values = new Float32Array(size * size);
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        values = sharpenInkBuffer(data, size);
      }
      resolve({ width: size, height: size, values, label: design.name });
    };
    img.onerror = () => {
      resolve({ width: 32, height: 32, values: new Float32Array(1024), label: design.name });
    };
    img.src = design.dataUrl;
  });
}

export type StarterStencilId = 'crescent' | 'sunburst' | 'botanical' | 'orbit';

export const STARTER_STENCILS: Array<{ id: StarterStencilId; label: string }> = [
  { id: 'crescent', label: 'Crescent' },
  { id: 'sunburst', label: 'Sunburst' },
  { id: 'botanical', label: 'Lotus Ring' },
  { id: 'orbit', label: 'Armillary' },
];

/** Pure deterministic Canvas stencil painter for quick starter custom designs (zero AI). */
export function paintStarterStencil(
  ctx: CanvasRenderingContext2D,
  size: number,
  stencil: StarterStencilId
): void {
  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#121813';
  ctx.fillStyle = '#121813';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (stencil === 'crescent') {
    ctx.beginPath();
    ctx.arc(cx - size * 0.02, cy, size * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx + size * 0.1, cy - size * 0.05, size * 0.27, 0, Math.PI * 2);
    ctx.fill();
    // Delicate companion stars & orbital arc
    ctx.strokeStyle = '#121813';
    ctx.lineWidth = size * 0.012;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.42, -Math.PI * 0.35, Math.PI * 0.55);
    ctx.stroke();
    ctx.fillStyle = '#121813';
    const stars = [
      [0.68, 0.28, 0.026],
      [0.76, 0.42, 0.018],
      [0.62, 0.44, 0.014],
    ];
    for (const [sx, sy, sr] of stars) {
      const px = sx * size;
      const py = sy * size;
      const r = sr * size;
      ctx.beginPath();
      ctx.moveTo(px, py - r * 1.4);
      ctx.quadraticCurveTo(px, py, px + r * 1.4, py);
      ctx.quadraticCurveTo(px, py, px, py + r * 1.4);
      ctx.quadraticCurveTo(px, py, px - r * 1.4, py);
      ctx.quadraticCurveTo(px, py, px, py - r * 1.4);
      ctx.fill();
    }
  } else if (stencil === 'sunburst') {
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = size * 0.018;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.2, 0, Math.PI * 2);
    ctx.stroke();
    const rays = 16;
    for (let i = 0; i < rays; i++) {
      const ang = (i / rays) * Math.PI * 2;
      const r0 = size * (i % 2 === 0 ? 0.23 : 0.26);
      const r1 = size * (i % 2 === 0 ? 0.44 : 0.36);
      ctx.lineWidth = size * (i % 2 === 0 ? 0.02 : 0.012);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.stroke();
    }
  } else if (stencil === 'botanical') {
    const petals = 8;
    ctx.lineWidth = size * 0.02;
    for (let i = 0; i < petals; i++) {
      const ang = (i / petals) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.08);
      ctx.quadraticCurveTo(size * 0.12, -size * 0.26, 0, -size * 0.42);
      ctx.quadraticCurveTo(-size * 0.12, -size * 0.26, 0, -size * 0.08);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.085, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = size * 0.012;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.lineWidth = size * 0.022;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.38, 0, Math.PI * 2);
    ctx.stroke();
    for (const [rx, ry, rot] of [
      [0.38, 0.16, -0.45],
      [0.38, 0.16, 0.45],
      [0.16, 0.38, 0.0],
    ]) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.lineWidth = size * 0.018;
      ctx.beginPath();
      ctx.ellipse(0, 0, size * rx, size * ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.075, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
