/**
 * تسجيل محركات المرحلة 4 (محور الشرائح + الشبكة الكاملة بين المحاور)
 * بنفس نمط المراحل 1-3: idempotent بفحص السجل مباشرة.
 * تشمل المرحلة أيضاً مغلف SVG في محور الصور الذي يكمل وصول كل
 * الصيغ الـ 23 إلى بعضها (شبكة كاملة: كل زوج له مسار).
 */
import { CONVERTER_REGISTRY, registerConverter } from '../../core/graph/registry';
import type { FormatHandler } from '../../core/graph/types';
import { slidesHandler, docSlidesHandler, slidesDocHandler, dataDocHandler, docDataHandler, dataSlidesHandler } from './slidesHandler';
import { svgWrapHandler } from '../image/svgWrapHandler';

const PHASE4_HANDLERS: FormatHandler[] = [
  slidesHandler,
  docSlidesHandler,
  slidesDocHandler,
  dataDocHandler,
  docDataHandler,
  dataSlidesHandler,
  svgWrapHandler,
];

/** تسجيل محركات المرحلة 4 (يتجاهل المُسجَّل مسبقاً) */
export function registerSlideHandlers(): void {
  for (const handler of PHASE4_HANDLERS) {
    const exists = CONVERTER_REGISTRY.some((h) => h.id === handler.id);
    if (!exists) registerConverter(handler);
  }
}
