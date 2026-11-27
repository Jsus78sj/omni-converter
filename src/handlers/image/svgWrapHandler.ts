/**
 * مغلف SVG — المرحلة 4 (إكمال الشبكة الكاملة)
 * صورة نقطية → SVG يحتضن الصورة كـ data URI داخل <image> —
 * SVG صالح يفتح في كل المتصفحات والمحررات، ويكمل جعلكل زوج من
 * الصيغ الـ 23 قابلاً للوصول (svg لم يكن هدفاً لأي محرك).
 * GIF المتحرك يُغلف بإطاره الأول (سلوك موثق).
 */
import type { ConversionFile, FormatHandler } from '../../core/graph/types';
import { baseName, extensionFor, mimeFor } from '../../core/graph/formats';
import { decodeToRaw } from './imageCanvas';

const RASTER_SOURCES = ['png', 'jpg', 'webp', 'bmp', 'gif', 'tiff'] as const;

function rawToPngDataUrl(rgba: Uint8Array, width: number, height: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تهيئة سياق الرسم Canvas');
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
  return canvas.toDataURL('image/png');
}

export const svgWrapHandler: FormatHandler = {
  id: 'image-svg-wrap',
  cost: 1,
  tier: 'direct',
  from: [...RASTER_SOURCES],
  to: ['svg'],
  supportsBatch: true,
  convert: async (inputs, target, _options, onProgress, signal) => {
    if (target !== 'svg') throw new Error(`هدف غير مدعوم في مغلف SVG: ${target}`);
    const outputs: ConversionFile[] = [];
    for (let i = 0; i < inputs.length; i++) {
      if (signal?.aborted) throw new DOMException('أُلغيت العملية', 'AbortError');
      const file = inputs[i];
      const raw = await decodeToRaw(file);
      const dataUrl = rawToPngDataUrl(raw.rgba, raw.width, raw.height);
      const svg =
        `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ` +
        `width="${raw.width}" height="${raw.height}" viewBox="0 0 ${raw.width} ${raw.height}">` +
        `<image width="${raw.width}" height="${raw.height}" xlink:href="${dataUrl}" href="${dataUrl}"/>` +
        `</svg>`;
      onProgress?.({ percent: Math.round(((i + 1) / inputs.length) * 100), stage: `تغليف SVG (${i + 1}/${inputs.length})` });
      outputs.push({
        name: `${baseName(file.name)}.${extensionFor('svg')}`,
        format: 'svg',
        mime: mimeFor('svg'),
        bytes: new TextEncoder().encode(svg),
      });
    }
    return outputs;
  },
};
