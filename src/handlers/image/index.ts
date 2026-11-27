/**
 * تسجيل محركات المرحلة 1 (محور الصور + جسور PDF) في السجل المركزي
 * تُستدعى مرة واحدة من main.tsx؛ أي محرك جديد هنا يفتح مساراته تلقائياً.
 * التسجيل idempotent: يفحص وجود المحرك في السجل بدل حالة وحدة خارجية
 * (فيعمل صحيحاً بعد تفريغ السجل في الاختبارات أيضاً).
 */
import { CONVERTER_REGISTRY, registerConverter } from '../../core/graph/registry';
import type { FormatHandler } from '../../core/graph/types';
import { imageRasterHandler } from './imageRasterHandler';
import { svgRenderHandler } from './svgRenderHandler';
import { imagesToPdfHandler } from './imagesToPdfHandler';
import { pdfRasterizeHandler } from './pdfRasterizeHandler';

const PHASE1_HANDLERS: FormatHandler[] = [
  imageRasterHandler,
  svgRenderHandler,
  imagesToPdfHandler,
  pdfRasterizeHandler,
];

/** تسجيل محركات الصور الأربعة (يتجاهل المُسجَّل مسبقاً) */
export function registerImageHandlers(): void {
  for (const handler of PHASE1_HANDLERS) {
    const exists = CONVERTER_REGISTRY.some((h) => h.id === handler.id);
    if (!exists) registerConverter(handler);
  }
}
