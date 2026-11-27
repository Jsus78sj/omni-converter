/**
 * تسجيل محركات المرحلة 3 (محور المستندات والجسر العربي) في السجل المركزي
 * بنفس نمط المراحل 1-2: idempotent بفحص السجل مباشرة.
 */
import { CONVERTER_REGISTRY, registerConverter } from '../../core/graph/registry';
import type { FormatHandler } from '../../core/graph/types';
import { documentHandler } from './documentHandler';

const PHASE3_HANDLERS: FormatHandler[] = [documentHandler];

/** تسجيل محرك المستندات الموحد (يتجاهل المُسجَّل مسبقاً) */
export function registerDocumentHandlers(): void {
  for (const handler of PHASE3_HANDLERS) {
    const exists = CONVERTER_REGISTRY.some((h) => h.id === handler.id);
    if (!exists) registerConverter(handler);
  }
}
