/**
 * جسور جداول↔مستندات وجداول→شرائح — المرحلة 4 (الشبكة الكاملة بين المحاور)
 * sheetToDoc: تقرير بيانات — عنوان عام + فقرة تعريفية + جدول لكل ورقة
 * (سقف 300 صف للجدول مع ملاحظة «+N صفوف»).
 * docToSheet: استخراج كتل الجداول من مستند إلى أوراق — بلا جداول يُرفض بوضوح.
 * sheetToDeck: شريحة عنوان + شريحة لكل صف (العنوان أول خلية، النقاط «رأس: قيمة»)
 * بسقف 100 شريحة، وصف أخير يذكّر بالعدد الكامل إن قُصّ.
 */
import type { ConversionFile } from '../../core/graph/types';
import { baseName } from '../../core/graph/formats';
import type { DocumentModel, DocBlock } from '../document/docModel';
import { textToRuns } from '../document/docModel';
import type { CellValue, SheetModel, WorkbookModel } from '../data/sheetModel';
import { cellToText, trimSheet } from '../data/sheetModel';
import { decodeBook, encodeBook } from '../data/sheetCodec';
import { decodeCsv, encodeCsv, type CsvDelimiter } from '../data/csvCodec';
import { decodeJson, decodeXml, tableify, encodeJson, encodeXml, sheetToTree, sheetToXmlTree } from '../data/xmlCodec';
import type { SlideDeck, Slide } from './slideModel';
import { emptySlide } from './slideModel';

const MAX_TABLE_ROWS = 300;
const MAX_SLIDES = 100;

// ─── فك مصادر الجداول (مشترك مع spreadsheetHandler) ──────────────────

/** فك أي مصدر جدولي إلى WorkbookModel */
export function decodeSheetSource(file: ConversionFile, delimiter: CsvDelimiter): WorkbookModel {
  if (file.format === 'csv') {
    const sheet = trimSheet(decodeCsv(file.bytes, baseName(file.name) || 'ورقة1', delimiter));
    return { sheets: [sheet] };
  }
  if (file.format === 'xlsx' || file.format === 'ods') return decodeBook(file.bytes);
  if (file.format === 'json' || file.format === 'xml') {
    const tree = file.format === 'json' ? decodeJson(file.bytes) : decodeXml(file.bytes);
    const rows = tableify(tree); // يرفض بوضوح إن لم تكن البيانات جدولية
    return { sheets: [trimSheet({ name: baseName(file.name) || 'ورقة1', rows })] };
  }
  throw new Error(`مصدر جدولي غير مدعوم: ${file.format}`);
}

/** ترميز WorkbookModel إلى صيغة الجداول */
export function encodeSheetTarget(book: WorkbookModel, target: string, delimiter: CsvDelimiter): Uint8Array {
  if (target === 'xlsx' || target === 'ods') return encodeBook(book, target);
  const sheet = book.sheets.find((s) => s.rows.length > 0) ?? book.sheets[0];
  if (!sheet) throw new Error('لا بيانات للترميز');
  if (target === 'csv') return encodeCsv(trimSheet(sheet), delimiter);
  if (target === 'json') return encodeJson(sheetToTree(trimSheet(sheet)));
  if (target === 'xml') return encodeXml(sheetToXmlTree(trimSheet(sheet)), 'rows');
  throw new Error(`هدف جداول غير مدعوم: ${target}`);
}

// ─── جداول → مستند (تقرير بيانات) ────────────────────────────────────

/** ورقة واحدة → كتلة جدول مستندية مع سقف صفوف */
function sheetToBlocks(sheet: SheetModel, index: number): DocBlock[] {
  const blocks: DocBlock[] = [];
  const name = sheet.name && sheet.name.trim() !== '' ? sheet.name : `ورقة ${index + 1}`;
  blocks.push({ type: 'heading', level: 2, runs: textToRuns(name) });
  const capped = sheet.rows.slice(0, MAX_TABLE_ROWS);
  if (capped.length > 0) {
    blocks.push({ type: 'table', rows: capped.map((row) => row.map((cell) => cellToText(cell))), header: true });
  }
  if (sheet.rows.length > MAX_TABLE_ROWS) {
    blocks.push({
      type: 'paragraph',
      runs: textToRuns(`(تم اقتطاع العرض عند ${MAX_TABLE_ROWS} صفاً من أصل ${sheet.rows.length} — الكامل في ملف الجداول الأصلي)`),
    });
  }
  return blocks;
}

/** بيانات جدولية → مستند تقرير */
export function sheetToDoc(file: ConversionFile, delimiter: CsvDelimiter): DocumentModel {
  const book = decodeSheetSource(file, delimiter);
  const trimmed = book.sheets.map((s) => trimSheet(s));
  const totalRows = trimmed.reduce((sum, s) => sum + s.rows.length, 0);
  const blocks: DocBlock[] = [
    { type: 'heading', level: 1, runs: textToRuns(`تقرير البيانات: ${baseName(file.name)}`) },
    {
      type: 'paragraph',
      runs: textToRuns(
        `مستند مولّد آلياً من ملف ${file.name} — ${trimmed.length} ${trimmed.length === 1 ? 'ورقة' : 'أوراق'} و${totalRows} ${totalRows === 1 ? 'صف' : 'صفوف'} بيانات.`,
      ),
    },
  ];
  trimmed.forEach((sheet, i) => blocks.push(...sheetToBlocks(sheet, i)));
  return { title: `تقرير البيانات: ${baseName(file.name)}`, blocks };
}

// ─── مستند → جداول (استخراج الجداول) ────────────────────────────────

/** مستند → WorkbookModel من كتل الجداول (يرفض إن لم توجد جداول) */
export function docToSheet(doc: DocumentModel): WorkbookModel {
  const tables = doc.blocks.filter((b) => b.type === 'table') as { rows: string[][]; header: boolean }[];
  if (tables.length === 0) {
    throw new Error('لا توجد جداول في المستند — استخراج الجداول يتطلب جدولاً واحداً على الأقل (جرب هدفاً نصياً md/html)');
  }
  return {
    sheets: tables.map((table, i) => ({
      name: `جدول ${i + 1}`,
      rows: table.rows.map((row) => row.map((cell) => normalizeCell(cell))),
    })),
  };
}

/** خلية نصية: رقّم إن كانت رقماً فعلياً (ليتسلق في Excel) */
function normalizeCell(text: string): CellValue {
  const t = text.trim();
  if (t === '') return null;
  if (/^-?\d+(\.\d+)?$/.test(t)) {
    const n = Number(t);
    if (Number.isFinite(n)) return n;
  }
  return t;
}

// ─── جداول → شرائح ──────────────────────────────────────────────────

/** بيانات جدولية → عرض: شريحة لكل صف بسقف MAX_SLIDES */
export function sheetToDeck(file: ConversionFile, delimiter: CsvDelimiter): SlideDeck {
  const book = decodeSheetSource(file, delimiter);
  const sheet = book.sheets.find((s) => s.rows.length > 0) ?? book.sheets[0];
  if (!sheet || sheet.rows.length === 0) throw new Error('الملف لا يحتوي أي صفوف بيانات');
  const trimmed = trimSheet(sheet);
  const rows = trimmed.rows.map((row) => row.map((cell) => cellToText(cell)));
  const headers = rows[0];
  const dataRows = rows.slice(1);

  const slides: Slide[] = [];
  slides.push(emptySlide(textToRuns(`${baseName(file.name)} — ${dataRows.length} ${dataRows.length === 1 ? 'سجل' : 'سجلات'}`)));
  for (const row of dataRows.slice(0, MAX_SLIDES - 2)) {
    const title = row[0] !== '' ? row[0] : 'سجل';
    const bullets = row
      .slice(1)
      .map((value, i) => (value === '' ? null : { runs: textToRuns(`${headers[i + 1] ?? 'عمود ' + (i + 1)}: ${value}`) }))
      .filter((b): b is { runs: ReturnType<typeof textToRuns> } => b !== null);
    const slide = emptySlide(textToRuns(title));
    slide.bullets = bullets;
    slides.push(slide);
  }
  if (dataRows.length > MAX_SLIDES - 2) {
    const note = emptySlide(textToRuns('تنبيه الاقتطاع'));
    note.bullets.push({
      runs: textToRuns(`انحصر العرض بأول ${MAX_SLIDES - 2} سجلاً من أصل ${dataRows.length} — الهدف pptx/odp للعروض المختصرة`),
    });
    slides.push(note);
  }
  return { title: baseName(file.name), slides };
}
