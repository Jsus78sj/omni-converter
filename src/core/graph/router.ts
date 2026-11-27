/**
 * خوارزمية Dijkstra لإيجاد المسار الأمثل في الرسم البياني للتحويلات — المرحلة 0
 * وحدة نقية: تستقبل الحواف كوسيطة صريحة لتجنّب الاعتمادية الدائرية مع السجل.
 */
import type {
  ConversionEdge,
  ConversionRoute,
  FormatId,
  QualityTier,
  RouteSearchOptions,
  RouteStep,
} from './types';
import { FORMAT_IDS } from './formats';

/** حافة الرسم البياني المستخدمة داخل المحرك */
export type GraphEdge = ConversionEdge;

const MAX_NODES = FORMAT_IDS.length;

/** تصنيف شارة جودة المسار: OCR إن وُجدت حافة OCR، وإلا مباشر لخطوة واحدة، وإلا متعدد الخطوات */
export function routeTierOf(steps: readonly RouteStep[]): QualityTier {
  if (steps.some((s) => s.tier === 'ocr')) return 'ocr';
  if (steps.length === 1) return 'direct';
  return 'multi-step';
}

interface RelaxState {
  dist: Map<FormatId, number>;
  steps: Map<FormatId, number>;
  prevEdge: Map<FormatId, GraphEdge>;
  prevNode: Map<FormatId, FormatId>;
}

function buildAdjacency(edges: readonly GraphEdge[], allowOcr: boolean): Map<FormatId, GraphEdge[]> {
  const adj = new Map<FormatId, GraphEdge[]>();
  for (const e of edges) {
    if (e.from === e.to) continue;
    if (e.requiresOcr && !allowOcr) continue;
    const list = adj.get(e.from);
    if (list) list.push(e);
    else adj.set(e.from, [e]);
  }
  return adj;
}

/** Dijkstra من مصدر واحد مع كسر التعادل بعدد خطوات أقل */
function dijkstraFrom(
  source: FormatId,
  adjacency: Map<FormatId, GraphEdge[]>,
): RelaxState {
  const state: RelaxState = {
    dist: new Map([[source, 0]]),
    steps: new Map([[source, 0]]),
    prevEdge: new Map(),
    prevNode: new Map(),
  };
  const visited = new Set<FormatId>();
  // طابور بسيط مرتّب — الشبكة صغيرة (23 عقدة) فالأداء ممتاز دون كومة ثنائية
  type QueueItem = { node: FormatId; cost: number; steps: number };
  const queue: QueueItem[] = [{ node: source, cost: 0, steps: 0 }];

  while (queue.length > 0) {
    // إخراج العنصر الأرخص (ثم الأقل خطوات عند التعادل)
    let bestIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      const a = queue[i], b = queue[bestIdx];
      if (a.cost < b.cost || (a.cost === b.cost && a.steps < b.steps)) bestIdx = i;
    }
    const current = queue.splice(bestIdx, 1)[0];
    if (visited.has(current.node)) continue;
    visited.add(current.node);
    if (visited.size >= MAX_NODES) break;

    const outEdges = adjacency.get(current.node);
    if (!outEdges) continue;
    for (const edge of outEdges) {
      if (visited.has(edge.to)) continue;
      const candCost = (state.dist.get(current.node) ?? Number.POSITIVE_INFINITY) + edge.cost;
      const candSteps = (state.steps.get(current.node) ?? Number.MAX_SAFE_INTEGER) + 1;
      const knownCost = state.dist.get(edge.to);
      const knownSteps = state.steps.get(edge.to);
      const better =
        knownCost === undefined ||
        candCost < knownCost ||
        (candCost === knownCost && knownSteps !== undefined && candSteps < knownSteps);
      if (better) {
        state.dist.set(edge.to, candCost);
        state.steps.set(edge.to, candSteps);
        state.prevEdge.set(edge.to, edge);
        state.prevNode.set(edge.to, current.node);
        queue.push({ node: edge.to, cost: candCost, steps: candSteps });
      }
    }
  }
  return state;
}

/** إعادة بناء خطوات المسار من حالة الاسترخاء */
function reconstructSteps(target: FormatId, state: RelaxState): RouteStep[] {
  const steps: RouteStep[] = [];
  let node: FormatId | undefined = target;
  while (node !== undefined && state.prevEdge.has(node)) {
    const edge = state.prevEdge.get(node)!;
    steps.push({
      from: edge.from,
      to: edge.to,
      handlerId: edge.handlerId,
      cost: edge.cost,
      tier: edge.tier,
    });
    node = state.prevNode.get(node);
  }
  steps.reverse();
  return steps;
}

/**
 * إيجاد المسار الأمثل من مصدر إلى هدف عبر الحواف المعطاة.
 * يعيد null إن لم يوجد مسار (أو كان الهدف هو المصدر نفسه).
 */
export function findRoute(
  source: FormatId,
  target: FormatId,
  edges: readonly GraphEdge[],
  options: RouteSearchOptions = {},
): ConversionRoute | null {
  const allowOcr = options.allowOcr ?? true;
  if (source === target) return null;
  const adjacency = buildAdjacency(edges, allowOcr);
  if (!adjacency.has(source)) return null;
  const state = dijkstraFrom(source, adjacency);
  const dist = state.dist.get(target);
  if (dist === undefined) return null;
  const steps = reconstructSteps(target, state);
  if (steps.length === 0) return null;
  return { steps, totalCost: dist, tier: routeTierOf(steps) };
}

export interface ConversionMapEntry {
  /** الصيغ الهدف المتاحة مرتبة حسب ترتيب تعريف الصيغ */
  targets: FormatId[];
  /** شارة الجودة لكل هدف */
  tierByTarget: Partial<Record<FormatId, QualityTier>>;
}

/**
 * توليد خريطة التحويلات تلقائياً: لكل صيغة مصدر قائمة الصيغ المتاحة لها.
 * تُستدعى من السجل فور تسجيل أي محوّل جديد.
 */
export function computeConversionMap(
  edges: readonly GraphEdge[],
): Record<FormatId, ConversionMapEntry> {
  const adjacency = buildAdjacency(edges, true);
  const result = {} as Record<FormatId, ConversionMapEntry>;
  const sources = new Set<FormatId>(edges.map((e) => e.from));
  for (const source of FORMAT_IDS) {
    if (!sources.has(source)) continue;
    const state = dijkstraFrom(source, adjacency);
    const targets: FormatId[] = [];
    const tierByTarget: Partial<Record<FormatId, QualityTier>> = {};
    for (const target of FORMAT_IDS) {
      if (target === source || !state.dist.has(target)) continue;
      const steps = reconstructSteps(target, state);
      if (steps.length === 0) continue;
      targets.push(target);
      tierByTarget[target] = routeTierOf(steps);
    }
    result[source] = { targets, tierByTarget };
  }
  return result;
}
