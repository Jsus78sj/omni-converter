/**
 * كودك XML + الجسور بين الشجرة والجدول — المرحلة 2
 * عبر fast-xml-parser (يعمل في Node والمتصفح):
 * - XML → شجرة JSON عامة (الخصائص ببادئة @_، القيم الرقمية محوَّلة)
 * - شجرة JSON → XML منسّق
 * - تسطيح شجرة جدولية إلى صفوف (tableify) لصيغ الجداول
 * - بناء شجرة من جدول (الصف الأول ترويسة) لصيغة xml/json من مصدر جدولي
 */
import { XMLParser, XMLBuilder } from 'fast-xml-parser';
import type { CellValue, SheetModel } from './sheetModel';
import { cellToText, textToCell } from './sheetModel';

const TEXT_NODE = '#text';

const parser = new XMLParser({
  attributeNamePrefix: '@_',
  ignoreAttributes: false,
  parseTagValue: true,
  parseAttributeValue: true,
  trimValues: true,
  textNodeName: TEXT_NODE,
});

const builder = new XMLBuilder({
  attributeNamePrefix: '@_',
  ignoreAttributes: false,
  format: true,
  indentBy: '  ',
  suppressEmptyNode: true,
  textNodeName: TEXT_NODE,
});

/** فك ملف XML إلى شجرة JSON (كائن الجذر) */
export function decodeXml(bytes: Uint8Array): Record<string, unknown> {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const tree = parser.parse(text) as Record<string, unknown>;
  const keys = Object.keys(tree);
  if (keys.length === 0) throw new Error('XML فارغ أو غير صالح');
  return tree;
}

/** ترميز شجرة JSON إلى XML منسّق (جذر الوسم root افتراضياً) */
export function encodeXml(tree: unknown, rootName = 'root'): Uint8Array {
  const wrapped =
    typeof tree === 'object' && tree !== null && !Array.isArray(tree)
      ? (tree as Record<string, unknown>)
      : { [rootName]: tree };
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n${builder.build(wrapped)}`;
  return new TextEncoder().encode(xml);
}

/** فك ملف JSON إلى شجرة (مصفوفة أو كائن) */
export function decodeJson(bytes: Uint8Array): unknown {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error('ملف JSON غير صالح (خطأ في البنية أو الترميز)');
  }
}

/** ترميز شجرة إلى JSON منسّق مع ضمان ترميز UTF-8 سليم */
export function encodeJson(tree: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(tree, null, 2) + '\n');
}

/**
 * تسطيح شجرة جدولية إلى صفوف:
 * - مصفوفة كائنات/مصفوفات → الترويسة اتحاد المفاتيح بترتيب أول ظهور
 * - كائن فيه مصفوفة واحدة بارزة (مثل {data:[...]}) → تُستخدم المصفوفة
 * - غير جدولي → خطأ بوضوح (المستخدم يحوّل شجرة إلى شجرة فقط)
 */
export function tableify(tree: unknown): CellValue[][] {
  const list = extractTabularArray(tree);
  const headers: string[] = [];
  const headerSet = new Set<string>();
  const normalized: Record<string, unknown>[] = [];

  for (const item of list) {
    if (Array.isArray(item)) {
      const obj: Record<string, unknown> = {};
      item.forEach((v, i) => (obj[`العمود ${i + 1}`] = v));
      normalized.push(obj);
    } else if (typeof item === 'object' && item !== null) {
      normalized.push(item as Record<string, unknown>);
    } else {
      // مصفوفة قيم بدائية → عمود واحد
      normalized.push({ القيمة: item });
    }
  }

  for (const obj of normalized) {
    for (const key of Object.keys(obj)) {
      if (!headerSet.has(key)) {
        headerSet.add(key);
        headers.push(key);
      }
    }
  }
  if (headers.length === 0) throw new Error('البيانات لا تحتوي أعمدة قابلة للتحويل');

  const rows: CellValue[][] = [headers.map((h) => h)];
  for (const obj of normalized) {
    rows.push(headers.map((h) => textToCell(obj[h])));
  }
  return rows;
}

/**
 * استخراج المصفوفة الجدولية من الشجرة:
 * - مصفوفة مباشرة → هي الجدول
 * - أغلفة ذات مفتاح واحد تُفك تتابعياً: {rows:{row:[…]}} → [ … ]
 * - كائن بمفاتيح متعددة → سجل مفرد (صف واحد)
 * - قيمة غير كائنية → خطأ واضح
 */
function extractTabularArray(tree: unknown): unknown[] {
  let current = tree;
  while (typeof current === 'object' && current !== null && !Array.isArray(current)) {
    const entries = Object.entries(current as Record<string, unknown>);
    if (entries.length === 0) throw new Error('البيانات لا تحتوي أعمدة قابلة للتحويل');
    if (entries.length === 1) {
      current = entries[0][1]; // فك الغلاف ذي المفتاح الواحد
      continue;
    }
    // سجل مفرد متعدد المفاتيح
    return [current];
  }
  if (Array.isArray(current)) return current;
  throw new Error('البيانات غير جدولية — للمصادر غير القابلة للتسطيح استخدم الهدف JSON أو XML');
}

/** بناء شجرة JSON من ورقة: الصف الأول ترويسة → مصفوفة كائنات */
export function sheetToTree(sheet: SheetModel): unknown[] {
  const rows = sheet.rows;
  if (rows.length === 0) return [];
  const headers = rows[0].map((c, i) => {
    const text = cellToText(c).trim();
    return text === '' ? `العمود ${i + 1}` : text;
  });
  const out: Record<string, unknown>[] = [];
  for (const row of rows.slice(1)) {
    // صف فارغ تماماً → تجاهل
    if (row.every((c) => c === null || cellToText(c).trim() === '')) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      obj[h] = cellToTreeValue(row[i] ?? null);
    });
    out.push(obj);
  }
  return out;
}

/** قيمة خلية داخل شجرة: التاريخ نص، والبقية أنواعها الأصلية */
function cellToTreeValue(cell: CellValue): unknown {
  if (cell instanceof Date) return cellToText(cell);
  return cell === null ? '' : cell;
}

/** بناء XML جدولي من ورقة: <rows><row><عمود>قيمة</عمود>… */
export function sheetToXmlTree(sheet: SheetModel): Record<string, unknown> {
  const rows = sheetToTree(sheet) as Record<string, unknown>[];
  return { rows: { row: rows } };
}
