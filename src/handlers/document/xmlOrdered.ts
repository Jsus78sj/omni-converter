/**
 * أدوات XML المحافظة على الترتيب (fast-xml-parser v5 preserveOrder) — المرحلة 3
 * بنية العقدة: { الوسم: [الأبناء] } والخصائص عنصر شقيق { ':@': {...} } في نفس المصفوفة
 * — childrenOf تدمج الخصائص الشقيقة في العقدة السابقة تلقائياً.
 */
import { XMLParser } from 'fast-xml-parser';

export type XmlNode = Record<string, unknown>;

/** محلل XML محافظ للترتيب يعيد قائمة عقد الجذر */
export function parseOrdered(xml: string): XmlNode[] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    preserveOrder: true,
    trimValues: false,
    textNodeName: '#text',
    ignoreDeclaration: true,
    ignorePiTags: true,
    parseTagValue: false,
    parseAttributeValue: false,
  });
  return parser.parse(xml) as XmlNode[];
}

/** دمج عناصر الخصائص {:@} الشقيقة في العقد السابقة */
function mergeAttrSiblings(nodes: unknown[]): XmlNode[] {
  const merged: XmlNode[] = [];
  for (const child of nodes) {
    const obj = (child ?? {}) as XmlNode;
    const keys = Object.keys(obj);
    if (keys.length === 1 && keys[0] === ':@') {
      if (merged.length > 0) {
        (merged[merged.length - 1] as XmlNode)[':@'] = obj[':@'];
      }
      continue;
    }
    merged.push(obj);
  }
  return merged;
}

/** اسم وسم العقدة (#text للنص الخام، undefined لعنصر خصائص صرف) */
export function tagOf(node: unknown): string | undefined {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return undefined;
  const obj = node as XmlNode;
  for (const key of Object.keys(obj)) {
    if (key === ':@') continue;
    return key;
  }
  return undefined;
}

/** أبناء العقدة (مع دمج الخصائص الشقيقة) */
export function childrenOf(node: unknown): XmlNode[] {
  const tag = tagOf(node);
  if (!tag || tag === '#text') return [];
  const raw = ((node as XmlNode)[tag] as unknown[]) ?? [];
  return mergeAttrSiblings(raw);
}

/** نص العقدة النصية الخام ({#text} مباشرة أو داخل مصفوفة الوسم الابنة) */
export function textOf(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const obj = node as XmlNode;
  const direct = obj['#text'];
  if (typeof direct === 'string') return direct;
  const tag = tagOf(node);
  if (!tag) return '';
  const inner = (obj[tag] as unknown[])?.[0] as XmlNode | undefined;
  return inner && typeof inner['#text'] === 'string' ? (inner['#text'] as string) : '';
}

/** قيمة خاصية من العقدة (مثال: w:val) */
export function attrOf(node: unknown, name: string): string | undefined {
  if (!node || typeof node !== 'object') return undefined;
  const attrs = (node as XmlNode)[':@'] as Record<string, string> | undefined;
  return attrs?.[`@_${name}`];
}
