/**
 * أدوات تصيير SVG المشتركة بين المحركات (svgRender وimagesToPdf) — المرحلة 1
 */
import type { ConversionFile } from '../../core/graph/types';
import type { RawImage } from './bmpCodec';

export interface DecodedSvg {
  width: number;
  height: number;
  /** رسم السفح على سياق بالأبعاد المحددة */
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
}

const SVG_SCALE = 2;

/** فك SVG وإرجاع أبعاد دالة الرسم بدقة مضاعفة */
export async function decodeSvg(file: ConversionFile): Promise<DecodedSvg> {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(file.bytes);
  const blob = new Blob([file.bytes as BlobPart], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تعذر تصيير ملف SVG (XML تالف أو غير مدعوم)'));
      el.src = url;
    });
    const naturalW = img.naturalWidth || 800;
    const naturalH = img.naturalHeight || 600;
    // استخراج viewBox إن وُجد لأبعاد أدق
    const vbMatch = /viewBox\s*=\s*["']([^"']+)["']/i.exec(text);
    let vw = naturalW;
    let vh = naturalH;
    if (vbMatch) {
      const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
        vw = parts[2];
        vh = parts[3];
      }
    }
    return {
      width: Math.round(vw * SVG_SCALE),
      height: Math.round(vh * SVG_SCALE),
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** فك SVG إلى RawImage جاهز للترميز أو التضمين في PDF */
export async function svgRenderHelper(file: ConversionFile): Promise<RawImage> {
  const svg = await decodeSvg(file);
  const canvas = document.createElement('canvas');
  canvas.width = svg.width;
  canvas.height = svg.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تهيئة سياق الرسم Canvas');
  svg.draw(ctx, canvas.width, canvas.height);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, rgba: new Uint8Array(data.data) };
}
