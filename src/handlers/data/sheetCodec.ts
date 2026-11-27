/**
 * كودك XLSX/ODS عبر SheetJS — المرحلة 2
 * فك المصنفات (كل الأوراق، التواريخ كـ Date والأرقام خامة) وترميزها عودة
 * مع cellDates للحفاظ على أنواع البيانات. يعمل في Node والمتصفح.
 */
import * as XLSX from 'xlsx';
import type { CellValue, WorkbookModel } from './sheetModel';

/** فك XLSX أو ODS إلى WorkbookModel (كل الأوراق) */
export function decodeBook(bytes: Uint8Array): WorkbookModel {
  const wb = XLSX.read(bytes, { type: 'array', cellDates: true });
  const sheets = wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: true,
    }) as CellValue[][];
    return { name, rows: rows.map((row) => row.map(normalizeCell)) };
  });
  return { sheets };
}

/** توحيد القيم الخام القادمة من SheetJS */
function normalizeCell(value: unknown): CellValue {
  if (value === null || value === undefined) return null;
  const type = typeof value;
  if (type === 'string' || type === 'number' || type === 'boolean') return value as CellValue;
  if (value instanceof Date) return value;
  // كائنات خطأ SheetJS أو غيرها → نص فارغ
  return String(value);
}

/** ترميز WorkbookModel إلى XLSX أو ODS */
export function encodeBook(book: WorkbookModel, target: 'xlsx' | 'ods'): Uint8Array {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();
  for (const sheet of book.sheets) {
    // أسماء أوراق فريدة وصالحة (بدون []:*?/\)
    let name = sheet.name.replace(/[\\/*?:[\]]/g, ' ').trim() || 'ورقة';
    let suffix = 1;
    while (usedNames.has(name)) name = `${sheet.name.slice(0, 24)} ${++suffix}`;
    usedNames.add(name);
    const aoa = sheet.rows.map((row) =>
      row.map((cell) => (cell === null ? '' : cell)) as unknown[],
    );
    const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  if (wb.SheetNames.length === 0) throw new Error('لا توجد أوراق لترميز المصنف');
  const out = XLSX.write(wb, { type: 'array', cellDates: true, bookType: target });
  return new Uint8Array(out);
}
