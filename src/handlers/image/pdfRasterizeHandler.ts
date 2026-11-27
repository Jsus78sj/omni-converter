/**
 * محرك تصيير PDF إلى صور (المرحلة 1): PDF → PNG / JPG / WebP / TIFF
 * صفحة لكل صورة عبر pdfjs-dist بـ Worker محلي مضمّن في الحزمة (Offline كامل).
 * وزن المسار 3 — جسر عودة من محور التخطيط إلى محور الصور.
 */
import * as pdfjsLib from 'pdfjs-dist';
import type { ConversionFile, FormatHandler, ConversionProgress } from '../../core/graph/types';
import { baseName, mimeFor } from '../../core/graph/formats';
import { encodeRaw, scaleImage } from './imageCanvas';
import type { RawImage } from './bmpCodec';

// Worker محلي من الحزمة — لا استدعاء شبكة أبداً (في Node يُعتمد العامل الزائف)
if (!(typeof process !== 'undefined' && (process as { versions?: { node?: string } }).versions?.node)) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).href;
}

interface RasterizeOptions {
  quality: number;
  maxDim?: number;
  /** مقياس التصيير من مساحة PDF (افتراضي 2) */
  scale: number;
}

function parseOptions(options?: Record<string, unknown>): RasterizeOptions {
  const quality = Number(options?.quality);
  const maxDim = Number(options?.maxDim);
  const scale = Number(options?.renderScale);
  return {
    quality: Number.isFinite(quality) && quality >= 1 && quality <= 100 ? quality : 90,
    maxDim: Number.isFinite(maxDim) && maxDim >= 16 ? Math.round(maxDim) : undefined,
    scale: Number.isFinite(scale) && scale >= 1 && scale <= 4 ? scale : 2,
  };
}

/** تصيير صفحة واحدة إلى RawImage */
async function renderPageToRaw(
  page: import('pdfjs-dist').PDFPageProxy,
  renderScale: number,
): Promise<RawImage> {
  const viewport = page.getViewport({ scale: renderScale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تهيئة سياق الرسم Canvas');
  // خلفية بيضاء (PDF بلا خلفية صريحة يُطبع على أبيض)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, rgba: new Uint8Array(data.data) };
}

export const pdfRasterizeHandler: FormatHandler = {
  id: 'pdf-rasterize-pdfjs',
  cost: 3,
  tier: 'multi-step',
  from: ['pdf'],
  to: ['png', 'jpg', 'webp', 'tiff'],
  supportsBatch: true,
  convert: async (inputs, target, options, onProgress, signal) => {
    const opts = parseOptions(options);
    const outputs: ConversionFile[] = [];

    for (let f = 0; f < inputs.length; f++) {
      if (signal?.aborted) throw new DOMException('أُلغيت العملية', 'AbortError');
      const file = inputs[f];
      const loadingTask = pdfjsLib.getDocument({ data: file.bytes.slice() });
      const doc = await loadingTask.promise;
      const base = baseName(file.name);
      const totalPages = doc.numPages;

      for (let p = 1; p <= totalPages; p++) {
        if (signal?.aborted) throw new DOMException('أُلغيت العملية', 'AbortError');
        const page = await doc.getPage(p);
        let raw = await renderPageToRaw(page, opts.scale);
        page.cleanup();
        if (opts.maxDim) raw = scaleImage(raw, opts.maxDim);
        const bytes = await encodeRaw(raw, target, { quality: opts.quality });
        const progress: ConversionProgress = {
          percent: Math.round((p / totalPages) * 100),
          stage: `تصيير PDF: صفحة ${p} من ${totalPages}`,
        };
        onProgress?.(progress);
        outputs.push({
          name: `${base}-ص${p}.${target}`,
          format: target,
          mime: mimeFor(target),
          bytes,
        });
      }
      await doc.cleanup();
      await loadingTask.destroy();
    }
    return outputs;
  },
};
