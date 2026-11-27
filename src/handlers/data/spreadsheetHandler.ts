/**
 * محرك الجداول (المرحلة 2): XLSX/ODS/CSV → XLSX/ODS/CSV/JSON/XML
 * فك المصدر إلى WorkbookModel (كل الأوراق) ثم ترميز الهدف:
 * - xlsx/ods: كل الأوراق
 * - csv/json/xml: أول ورقة غير فارغة
 * وزن المسار 1 — مباشر داخل محور الجداول.
 */
import type { ConversionFile, FormatHandler } from '../../core/graph/types';
import { baseName, extensionFor, mimeFor } from '../../core/graph/formats';
import { decodeBook, encodeBook } from './sheetCodec';
import { decodeCsv, encodeCsv, type CsvDelimiter } from './csvCodec';
import { encodeJson, encodeXml, sheetToTree, sheetToXmlTree } from './xmlCodec';
import { firstNonEmptySheet, trimSheet, type CellValue } from './sheetModel';

const TABLE_SOURCES = ['xlsx', 'ods', 'csv'] as const;

interface DataOptions {
  delimiter: CsvDelimiter;
}

function parseOptions(options?: Record<string, unknown>): DataOptions {
  const d = options?.delimiter;
  const delimiter: CsvDelimiter = d === ';' || d === '\t' ? d : ',';
  return { delimiter };
}

/** فك أي مصدر جدولي إلى WorkbookModel */
function decodeSource(file: ConversionFile, delimiter: CsvDelimiter) {
  if (file.format === 'csv') {
    const sheet = trimSheet(decodeCsv(file.bytes, baseName(file.name) || 'ورقة1', delimiter));
    return { sheets: [sheet] };
  }
  if (file.format === 'xlsx' || file.format === 'ods') return decodeBook(file.bytes);
  throw new Error(`مصدر جدولي غير مدعوم: ${file.format}`);
}

/** ترميز WorkbookModel إلى صيغة الهدف */
function encodeTarget(
  book: { sheets: { name: string; rows: CellValue[][] }[] },
  target: 'xlsx' | 'ods' | 'csv' | 'json' | 'xml',
  opts: DataOptions,
): Uint8Array {
  if (target === 'xlsx' || target === 'ods') return encodeBook(book, target);
  const sheet = firstNonEmptySheet(book);
  if (target === 'csv') return encodeCsv(trimSheet(sheet), opts.delimiter);
  if (target === 'json') return encodeJson(sheetToTree(trimSheet(sheet)));
  return encodeXml(sheetToXmlTree(trimSheet(sheet)), 'rows');
}

export const spreadsheetHandler: FormatHandler = {
  id: 'data-spreadsheet-sheetjs',
  cost: 1,
  tier: 'direct',
  from: [...TABLE_SOURCES],
  to: ['xlsx', 'ods', 'csv', 'json', 'xml'],
  supportsBatch: true,
  convert: async (inputs, target, options, onProgress, signal) => {
    const opts = parseOptions(options);
    if (target !== 'xlsx' && target !== 'ods' && target !== 'csv' && target !== 'json' && target !== 'xml') {
      throw new Error(`هدف غير مدعوم في محرك الجداول: ${target}`);
    }
    const outputs: ConversionFile[] = [];
    for (let i = 0; i < inputs.length; i++) {
      if (signal?.aborted) throw new DOMException('أُلغيت العملية', 'AbortError');
      const file = inputs[i];
      const book = decodeSource(file, opts.delimiter);
      const bytes = encodeTarget(book, target, opts);
      onProgress?.({
        percent: Math.round(((i + 1) / inputs.length) * 100),
        stage: `تحويل الجداول (${i + 1}/${inputs.length})`,
      });
      outputs.push({
        name: `${baseName(file.name)}.${extensionFor(target)}`,
        format: target,
        mime: mimeFor(target),
        bytes,
      });
    }
    return outputs;
  },
};
