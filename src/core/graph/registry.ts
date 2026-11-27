/**
 * سجل المحوّلات (CONVERTER_REGISTRY) والتوليد الآلي لخريطة التحويلات (CONVERSION_MAP) — المرحلة 0
 * فور تسجيل أي FormatHandler يُعاد بناء الرسم البياني وخريطة الأهداف لكل مصدر تلقائياً.
 */
import type {
  ConversionRoute,
  FormatHandler,
  FormatId,
  QualityTier,
  RouteSearchOptions,
} from './types';
import { computeConversionMap, findRoute, type GraphEdge } from './router';

/** السجل الحيّ للمحوّلات المسجّلة */
export const CONVERTER_REGISTRY: FormatHandler[] = [];

let edgesCache: GraphEdge[] | null = null;
let registryVersion = 0;
const listeners = new Set<() => void>();

/** خريطة التحويلات المتاحة لكل صيغة مصدر (تتحدّث آلياً عند التسجيل) */
export let CONVERSION_MAP: Readonly<Partial<Record<FormatId, readonly FormatId[]>>> = {};

/** شارة الجودة لكل زوج (مصدر → هدف) */
export let CONVERSION_TIERS: Readonly<Partial<Record<FormatId, Partial<Record<FormatId, QualityTier>>>>> = {};

function emitChange(): void {
  registryVersion++;
  for (const cb of listeners) cb();
}

/** بناء حواف الرسم البياني من السجل (مع تخزين مؤقت) */
export function buildEdges(): GraphEdge[] {
  if (edgesCache) return edgesCache;
  const edges: GraphEdge[] = [];
  for (const handler of CONVERTER_REGISTRY) {
    const requiresOcr = handler.requiresOcr === true || handler.tier === 'ocr';
    for (const from of handler.from) {
      for (const to of handler.to) {
        if (from === to) continue;
        edges.push({
          from,
          to,
          handlerId: handler.id,
          cost: handler.cost,
          tier: requiresOcr ? 'ocr' : handler.tier,
          requiresOcr,
        });
      }
    }
  }
  edgesCache = edges;
  return edges;
}

function rebuildMaps(): void {
  edgesCache = null;
  const computed = computeConversionMap(buildEdges());
  const map: Partial<Record<FormatId, readonly FormatId[]>> = {};
  const tiers: Partial<Record<FormatId, Partial<Record<FormatId, QualityTier>>>> = {};
  for (const key of Object.keys(computed) as FormatId[]) {
    map[key] = computed[key].targets;
    tiers[key] = computed[key].tierByTarget;
  }
  CONVERSION_MAP = map;
  CONVERSION_TIERS = tiers;
  emitChange();
}

/** التحقق من صحة المحوّل قبل التسجيل */
function validateHandler(handler: FormatHandler): void {
  if (!handler.id || handler.id.trim().length === 0) {
    throw new Error('registerConverter: معرّف المحوّل (id) مطلوب');
  }
  if (CONVERTER_REGISTRY.some((h) => h.id === handler.id)) {
    throw new Error(`registerConverter: يوجد محوّل مسجّل بنفس المعرف «${handler.id}»`);
  }
  if (!Number.isFinite(handler.cost) || handler.cost < 1) {
    throw new Error(`registerConverter: وزن المحوّل «${handler.id}» يجب أن يكون عدداً ≥ 1`);
  }
  if (!handler.from || handler.from.length === 0) {
    throw new Error(`registerConverter: المحوّل «${handler.id}» يجب أن يحدد صيغة مصدر واحدة على الأقل`);
  }
  if (!handler.to || handler.to.length === 0) {
    throw new Error(`registerConverter: المحوّل «${handler.id}» يجب أن يحدد صيغة هدف واحدة على الأقل`);
  }
  if (typeof handler.convert !== 'function') {
    throw new Error(`registerConverter: المحوّل «${handler.id}» يجب أن يقدّم دالة convert`);
  }
}

/** تسجيل محوّل جديد وإعادة توليد خريطة التحويلات تلقائياً */
export function registerConverter(handler: FormatHandler): void {
  validateHandler(handler);
  CONVERTER_REGISTRY.push(handler);
  rebuildMaps();
}

/** إزالة محوّل بمعرّفه (مفيد للاختبارات) */
export function unregisterConverter(id: string): void {
  const idx = CONVERTER_REGISTRY.findIndex((h) => h.id === id);
  if (idx >= 0) {
    CONVERTER_REGISTRY.splice(idx, 1);
    rebuildMaps();
  }
}

/** تفريغ السجل بالكامل (للاختبارات) */
export function resetRegistry(): void {
  CONVERTER_REGISTRY.length = 0;
  rebuildMaps();
}

export function getConverter(id: string): FormatHandler | undefined {
  return CONVERTER_REGISTRY.find((h) => h.id === id);
}

export function listConverters(): readonly FormatHandler[] {
  return CONVERTER_REGISTRY;
}

/** نسخة السجل — تتغير عند كل تسجيل/إزالة (لمتفاعلات React) */
export function getRegistryVersion(): number {
  return registryVersion;
}

export function subscribeRegistry(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** إيجاد المسار الأمثل من خلال السجل الحيّ */
export function findRouteFor(
  source: FormatId,
  target: FormatId,
  options: RouteSearchOptions = {},
): ConversionRoute | null {
  return findRoute(source, target, buildEdges(), options);
}

/** الصيغ المتاحة لصيغة مصدر معيّنة */
export function getAvailableTargets(source: FormatId): readonly FormatId[] {
  return CONVERSION_MAP[source] ?? [];
}

/** شارة الجودة لزوج (مصدر → هدف)، أو null إن لم يوجد مسار */
export function getRouteTier(source: FormatId, target: FormatId): QualityTier | null {
  return CONVERSION_TIERS[source]?.[target] ?? null;
}
