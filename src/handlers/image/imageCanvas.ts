/**
 * جسر Canvas: فك الصيغ النقطية إلى RGBA وترميزها عبر canvas.toBlob — المرحلة 1
 * يعمل في بيئة المتصفح/WebView فقط؛ الكودكات النقية (BMP/TIFF/GIF) في ملفات مستقلة.
 */
import type { ConversionFile, ConversionProgress, FormatId } from '../../core/graph/types';
import { decodeBmp, encodeBmp, type RawImage } from './bmpCodec';
import { decodeTiff, encodeTiff } from './tiffCodec';
import { encodeGif } from './gifCodec';

export interface ImageEncodeOptions {
  /** جودة JPEG/WebP/انطباع GIF 0-100 (الافتراضي 90) */
  quality?: number;
  /** تصغير لأقصى بعد (طول/عرض) مع حفظ النسبة — بلا تصغير افتراضياً */
  maxDim?: number;
  /** خلفية عند إسقاط الشفافية إلى صيغة بلا ألفا (JPG) — افتراضي أبيض */
  background?: string;
}

const SUPPORTED_CANVAS_MIME: Partial<Record<FormatId, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

/** فك ملف صورة نقطية إلى RawImage عبر المسار المناسب */
export async function decodeToRaw(file: ConversionFile): Promise<RawImage> {
  switch (file.format) {
    case 'bmp':
      return decodeBmp(file.bytes);
    case 'tiff':
      return decodeTiff(file.bytes);
    default: {
      // jpg/png/webp/gif: فك أصلي عبر عنصر صورة (GIF: الإطار الأول)
      const blob = new Blob([file.bytes as BlobPart], { type: file.mime });
      const url = URL.createObjectURL(blob);
      try {
        const img = await loadImage(url);
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('تعذر تهيئة سياق الرسم Canvas');
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        return { width: canvas.width, height: canvas.height, rgba: new Uint8Array(data.data) };
      } finally {
        URL.revokeObjectURL(url);
      }
    }
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذر فك الصورة (ملف تالف أو صيغة غير مدعومة في المتصفح)'));
    img.src = url;
  });
}

/** ترميز RawImage إلى صيغة الهدف مع خيارات الجودة والقياس */
export async function encodeRaw(
  image: RawImage,
  target: FormatId,
  options: ImageEncodeOptions = {},
): Promise<Uint8Array> {
  const scaled = options.maxDim ? scaleImage(image, options.maxDim) : image;

  // صيغ بترميز نقي (بلا Canvas): BMP وTIFF وGIF
  if (target === 'bmp') return encodeBmp(scaled);
  if (target === 'tiff') return encodeTiff(scaled);
  if (target === 'gif') return encodeGif(scaled);

  const mime = SUPPORTED_CANVAS_MIME[target];
  if (!mime) throw new Error(`ترميز صورة ${target} غير مدعوم في طبقة Canvas`);
  const canvas = document.createElement('canvas');
  canvas.width = scaled.width;
  canvas.height = scaled.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تهيئة سياق الرسم Canvas');

  // JPG بلا شفافية: نملأ الخلفية أولاً
  if (target === 'jpg') {
    ctx.fillStyle = options.background ?? '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.putImageData(new ImageData(new Uint8ClampedArray(scaled.rgba), scaled.width, scaled.height), 0, 0);

  const quality = Math.min(Math.max((options.quality ?? 90) / 100, 0), 1);
  const blob = await canvasToBlob(canvas, mime, quality);
  return new Uint8Array(await blob.arrayBuffer());
}

/** ترميز RawImage إلى blob صيغة canvas مباشرة (لدمج PDF دون مرور بايتات) */
export async function rawToCanvasBlob(
  image: RawImage,
  mime: 'image/png' | 'image/jpeg',
  options: ImageEncodeOptions = {},
): Promise<Blob> {
  const scaled = options.maxDim ? scaleImage(image, options.maxDim) : image;
  const canvas = document.createElement('canvas');
  canvas.width = scaled.width;
  canvas.height = scaled.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تهيئة سياق الرسم Canvas');
  if (mime === 'image/jpeg') {
    ctx.fillStyle = options.background ?? '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.putImageData(new ImageData(new Uint8ClampedArray(scaled.rgba), scaled.width, scaled.height), 0, 0);
  return canvasToBlob(canvas, mime, Math.min(Math.max((options.quality ?? 90) / 100, 0), 1));
}

/** تصغير الصورة لأقصى بعد مع الحفاظ على النسبة (لا تكبير) */
export function scaleImage(image: RawImage, maxDim: number): RawImage {
  const longest = Math.max(image.width, image.height);
  if (longest <= maxDim) return image;
  const ratio = maxDim / longest;
  const width = Math.max(1, Math.round(image.width * ratio));
  const height = Math.max(1, Math.round(image.height * ratio));
  const src = document.createElement('canvas');
  src.width = image.width;
  src.height = image.height;
  const sctx = src.getContext('2d');
  if (!sctx) throw new Error('تعذر تهيئة سياق الرسم Canvas');
  sctx.putImageData(new ImageData(new Uint8ClampedArray(image.rgba), image.width, image.height), 0, 0);
  const dst = document.createElement('canvas');
  dst.width = width;
  dst.height = height;
  const dctx = dst.getContext('2d');
  if (!dctx) throw new Error('تعذر تهيئة سياق الرسم Canvas');
  dctx.imageSmoothingQuality = 'high';
  dctx.drawImage(src, 0, 0, width, height);
  const data = dctx.getImageData(0, 0, width, height);
  return { width, height, rgba: new Uint8Array(data.data) };
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob && blob.size > 0) resolve(blob);
        else reject(new Error(`فشل ترميز Canvas إلى ${mime}`));
      },
      mime,
      quality,
    );
  });
}

/** تقدم بسيط: تقرير بعدد الملفات المنجزة */
export function batchProgress(
  index: number,
  total: number,
  label: string,
): ConversionProgress {
  return {
    percent: Math.round((index / Math.max(total, 1)) * 100),
    stage: `${label} (${index}/${total})`,
  };
}
