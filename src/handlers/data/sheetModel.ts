/**
 * النموذج الموحد لمحور الجداول (SHEET_HUB) — المرحلة 2
 * كل صيغ الجداول (XLSX/ODS/CSV) تُفكّ إلى WorkbookModel،
 * وصيغ البيانات المهيكلة (JSON/XML) تُفكّ إلى شجرة عامة.
 * المحركات تتحرك بين النموذجين عبر هذا الملف فقط.
 */

/** قيمة خلية جدولية: نص أو رقم أو منطقية أو تاريخ أو فارغة */
export type CellValue = string | number | boolean | Date | null;

/** ورقة واحدة: مصفوفة صفوف (الصف الأول عادةً الترويسة) */
export interface SheetModel {
  name: string;
  rows: CellValue[][];
}

/** مصنف كامل (عدة أوراق لصيغ XLSX/ODS، ورقة واحدة لـ CSV) */
export interface WorkbookModel {
  sheets: SheetModel[];
}

/** نص خلية للعرض في صيغ نصية: التاريخ ISO والتاريخ الفارغ نص فارغ */
export function cellToText(value: CellValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return dateToIso(value);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  return String(value);
}

/** تاريخ بصيغة YYYY-MM-DD (محلي بلا اختلاف توقيت) */
export function dateToIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hasTime = date.getHours() !== 0 || date.getMinutes() !== 0 || date.getSeconds() !== 0;
  if (!hasTime) return `${y}-${m}-${d}`;
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

/** قيمة نصية من JSON/XML إلى خلية: تحويل الرقم والمنطقية والسلسلة التاريخية */
export function textToCell(raw: unknown): CellValue {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' || typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') return raw;
  // كائن متداخل: سلسلة JSON مقروءة داخل الخلية
  return JSON.stringify(raw);
}

/** أول ورقة غير فارغة من مصنف (لسيَنَك csv/json/xml من مصدر متعدد الأوراق) */
export function firstNonEmptySheet(book: WorkbookModel): SheetModel {
  const sheet = book.sheets.find((s) => s.rows.length > 0) ?? book.sheets[0];
  if (!sheet) throw new Error('الملف لا يحتوي أي ورقة بيانات');
  return sheet;
}

/** تجاهل الصفوف/الأعمدة الزائدة الفارغة تماماً في نهاية الورقة */
export function trimSheet(sheet: SheetModel): SheetModel {
  const rows = sheet.rows.map((row) => [...row]);
  while (rows.length > 0 && rows[rows.length - 1].every((c) => c === null || c === '')) rows.pop();
  let width = 0;
  for (const row of rows) {
    let last = row.length - 1;
    while (last >= 0 && (row[last] === null || row[last] === '')) last--;
    width = Math.max(width, last + 1);
  }
  return { name: sheet.name, rows: rows.map((row) => row.slice(0, width)) };
}
