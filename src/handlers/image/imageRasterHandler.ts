/**
 * محرك الصور النقطي (المرحلة 1): تحويلات بين JPG · PNG · WebP · BMP · GIF · TIFF
 * وزن المسار 1 — مباشر داخل محور الصور بجودة قابلة للضبط.
 */
import type { ConversionFile, FormatHandler, FormatId } from '../../core/graph/types';
import { baseName, mimeFor } from '../../core/graph/formats';
import { decodeToRaw, encodeRaw, batchProgress, type ImageEncodeOptions } from './imageCanvas';

const RASTER: FormatId[] = ['jpg', 'png', 'webp', 'bmp', 'gif', 'tiff'];

/** قراءة خيارات الصور من لوحة الواجهة (quality/maxDim/رقمية) */
function parseOptions(options?: Record<string, unknown>): ImageEncodeOptions {
  const quality = Number(options?.quality);
  const maxDim = Number(options?.maxDim);
  return {
    quality: Number.isFinite(quality) && quality >= 1 && quality <= 100 ? quality : 90,
    maxDim: Number.isFinite(maxDim) && maxDim >= 16 ? Math.round(maxDim) : undefined,
  };
}

export const imageRasterHandler: FormatHandler = {
  id: 'image-raster-canvas',
  cost: 1,
  tier: 'direct',
  from: RASTER,
  to: RASTER,
  supportsBatch: true,
  convert: async (inputs, target, options, onProgress, signal) => {
    const opts = parseOptions(options);
    const outputs: ConversionFile[] = [];
    for (let i = 0; i < inputs.length; i++) {
      if (signal?.aborted) throw new DOMException('أُلغيت العملية', 'AbortError');
      const file = inputs[i];
      const raw = await decodeToRaw(file);
      const bytes = await encodeRaw(raw, target, opts);
      onProgress?.(batchProgress(i + 1, inputs.length, `تحويل الصور إلى ${target.toUpperCase()}`));
      outputs.push({
        name: `${baseName(file.name)}.${target === 'jpg' ? 'jpg' : target}`,
        format: target,
        mime: mimeFor(target),
        bytes,
      });
    }
    return outputs;
  },
};
