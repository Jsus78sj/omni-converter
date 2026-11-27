/**
 * محرك تصيير SVG إلى صور نقطية (المرحلة 1): SVG → PNG / JPG / WebP
 * تصيير أصلي عبر WebView بدقة مضاعفة (×2) لحدة عالية.
 */
import type { ConversionFile, FormatHandler } from '../../core/graph/types';
import { baseName, mimeFor } from '../../core/graph/formats';
import { batchProgress, encodeRaw } from './imageCanvas';
import { svgRenderHelper } from './svgRenderHelper';

function parseOptions(options?: Record<string, unknown>): { quality: number; maxDim?: number } {
  const quality = Number(options?.quality);
  const maxDim = Number(options?.maxDim);
  return {
    quality: Number.isFinite(quality) && quality >= 1 && quality <= 100 ? quality : 90,
    maxDim: Number.isFinite(maxDim) && maxDim >= 16 ? Math.round(maxDim) : undefined,
  };
}

/** تصغير RawImage على Canvas إلى أبعاد محددة */
function shrink(
  raw: { width: number; height: number; rgba: Uint8Array },
  w: number,
  h: number,
): { width: number; height: number; rgba: Uint8Array } {
  const src = document.createElement('canvas');
  src.width = raw.width;
  src.height = raw.height;
  const sctx = src.getContext('2d');
  if (!sctx) throw new Error('تعذر تهيئة سياق الرسم Canvas');
  sctx.putImageData(new ImageData(new Uint8ClampedArray(raw.rgba), raw.width, raw.height), 0, 0);
  const dst = document.createElement('canvas');
  dst.width = w;
  dst.height = h;
  const dctx = dst.getContext('2d');
  if (!dctx) throw new Error('تعذر تهيئة سياق الرسم Canvas');
  dctx.imageSmoothingQuality = 'high';
  dctx.drawImage(src, 0, 0, w, h);
  const data = dctx.getImageData(0, 0, w, h);
  return { width: w, height: h, rgba: new Uint8Array(data.data) };
}

export const svgRenderHandler: FormatHandler = {
  id: 'svg-render-webview',
  cost: 1,
  tier: 'direct',
  from: ['svg'],
  to: ['png', 'jpg', 'webp'],
  supportsBatch: true,
  convert: async (inputs, target, options, onProgress, signal) => {
    const opts = parseOptions(options);
    const outputs: ConversionFile[] = [];
    for (let i = 0; i < inputs.length; i++) {
      if (signal?.aborted) throw new DOMException('أُلغيت العملية', 'AbortError');
      const file = inputs[i];
      let raw = await svgRenderHelper(file);
      // إن طُلب maxDim أصغر من دقة التصيير نستخدمه، وإلا نبقي الدقة المضاعفة
      if (opts.maxDim && opts.maxDim < Math.max(raw.width, raw.height)) {
        const ratio = opts.maxDim / Math.max(raw.width, raw.height);
        raw = shrink(raw, Math.max(1, Math.round(raw.width * ratio)), Math.max(1, Math.round(raw.height * ratio)));
      }
      const bytes = await encodeRaw(raw, target, { quality: opts.quality });
      onProgress?.(batchProgress(i + 1, inputs.length, `تصيير SVG إلى ${target.toUpperCase()}`));
      outputs.push({
        name: `${baseName(file.name)}.${target}`,
        format: target,
        mime: mimeFor(target),
        bytes,
      });
    }
    return outputs;
  },
};
