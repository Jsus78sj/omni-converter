/**
 * كودك CSV نقي (بلا مكتبات) — المرحلة 2
 * فك RFC-4180 (اقتباسات، فاصلة داخل خلية، سطر جديد داخل خلية) مع كشف الفاصل
 * تلقائياً (فاصلة/فاصلة منقوطة/جدولة) وإسقاط BOM، وكتابة مع BOM لتوافق Excel العربي.
 * يعمل في Node والمتصفح — قابل للاختبار المباشر.
 */
import type { CellValue, SheetModel } from './sheetModel';
import { cellToText } from './sheetModel';

export type CsvDelimiter = ',' | ';' | '\t';

const CANDIDATE_DELIMITERS: CsvDelimiter[] = [',', ';', '\t'];

/** إسقاط BOM من بداية النص */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** كشف الفاصل الأكثر تكراراً خارج الاقتباسات في أول سطرين */
export function detectDelimiter(text: string): CsvDelimiter {
  const sample = stripBom(text).split(/\r?\n/).slice(0, 2).join('\n');
  let best: CsvDelimiter = ',';
  let bestCount = 0;
  for (const delimiter of CANDIDATE_DELIMITERS) {
    let count = 0;
    let inQuotes = false;
    for (let i = 0; i < sample.length; i++) {
      const ch = sample[i];
      if (ch === '"') {
        // اقتباس مزدوج داخل اقتباس = حرف حقيقي
        if (inQuotes && sample[i + 1] === '"') i++;
        else inQuotes = !inQuotes;
      } else if (!inQuotes && ch === delimiter) {
        count++;
      }
    }
    if (count > bestCount) {
      bestCount = count;
      best = delimiter;
    }
  }
  return best;
}

/** فك نص CSV إلى مصفوفة صفوف نصية */
export function parseCsvText(text: string, delimiter?: CsvDelimiter): string[][] {
  const clean = stripBom(text);
  const delimiterUsed = delimiter ?? detectDelimiter(clean);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiterUsed) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
      if (clean[i + 1] === '\n') i++;
    } else if (ch === '\n') {
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  // آخر خلية/صف (بلا سطر جديد في النهاية)
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** فك ملف CSV (بايتات UTF-8) إلى SheetModel */
export function decodeCsv(bytes: Uint8Array, name: string, delimiter?: CsvDelimiter): SheetModel {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const rawRows = parseCsvText(text, delimiter);
  return { name: name || 'ورقة1', rows: rawRows.map((row) => row.map((c) => (c === '' ? '' : c))) };
}

/** هل تحتاج السلسلة اقتباساً؟ (فاصل أو اقتباس أو سطر جديد أو مسافة طرفية) */
function needsQuoting(text: string, delimiter: string): boolean {
  return (
    text.includes(delimiter) ||
    text.includes('"') ||
    /[\r\n]/.test(text) ||
    text !== text.trim()
  );
}

/** ترميز ورقة إلى نص CSV (اقتباس عند الحاجة فقط) */
export function stringifyCsvText(rows: CellValue[][], delimiter: CsvDelimiter = ','): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const text = cellToText(cell);
          if (!needsQuoting(text, delimiter)) return text;
          return `"${text.replace(/"/g, '""')}"`;
        })
        .join(delimiter),
    )
    .join('\r\n');
}

/** ترميز ورقة إلى بايتات CSV مع BOM (توافق Excel العربي) */
export function encodeCsv(sheet: SheetModel, delimiter: CsvDelimiter = ',', withBom = true): Uint8Array {
  const text = stringifyCsvText(sheet.rows, delimiter);
  const withPrefix = withBom ? '\uFEFF' + text : text;
  return new TextEncoder().encode(withPrefix);
}
