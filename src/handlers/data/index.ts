/**
 * تسجيل محركات المرحلة 2 (محور الجداول والبيانات) في السجل المركزي
 * بنفس نمط المرحلة 1: idempotent بفحص السجل مباشرة (يعمل بعد resetRegistry في الاختبارات).
 */
import { CONVERTER_REGISTRY, registerConverter } from '../../core/graph/registry';
import type { FormatHandler } from '../../core/graph/types';
import { spreadsheetHandler } from './spreadsheetHandler';
import { structuredHandler } from './structuredHandler';
import { structuredToTableHandler } from './structuredToTableHandler';

const PHASE2_HANDLERS: FormatHandler[] = [
  spreadsheetHandler,
  structuredHandler,
  structuredToTableHandler,
];

/** تسجيل محركات الجداول الثلاثة (يتجاهل المُسجَّل مسبقاً) */
export function registerDataHandlers(): void {
  for (const handler of PHASE2_HANDLERS) {
    const exists = CONVERTER_REGISTRY.some((h) => h.id === handler.id);
    if (!exists) registerConverter(handler);
  }
}
