/**
 * محرك جسر البيانات المهيكلة إلى الجداول (المرحلة 2): JSON/XML → XLSX/ODS/CSV
 * يتطلب بيانات جدولية (مصفوفة كائنات أو كائن يحوي مصفوفة) — غير الجدولي
 * يُرفض برسالة واضحة توجّه المستخدم إلى هدف JSON/XML.
 * وزن المسار 1 — داخل المحور نفسه (تمثيل موحد Sheet).
 */
import type { ConversionFile, FormatHandler } from '../../core/graph/types';
import { baseName, extensionFor, mimeFor } from '../../core/graph/formats';
import { decodeJson, decodeXml, tableify } from './xmlCodec';
import { encodeBook } from './sheetCodec';
import { encodeCsv, type CsvDelimiter } from './csvCodec';
import { trimSheet } from './sheetModel';

export const structuredToTableHandler: FormatHandler = {
  id: 'data-tree-to-table',
  cost: 1,
  tier: 'direct',
  from: ['json', 'xml'],
  to: ['xlsx', 'ods', 'csv'],
  supportsBatch: true,
  convert: async (inputs, target, options, onProgress, signal) => {
    if (target !== 'xlsx' && target !== 'ods' && target !== 'csv') {
      throw new Error(`هدف غير مدعوم في جسر البيانات المهيكلة: ${target}`);
    }
    const d = options?.delimiter;
    const delimiter: CsvDelimiter = d === ';' || d === '\t' ? d : ',';
    const outputs: ConversionFile[] = [];

    for (let i = 0; i < inputs.length; i++) {
      if (signal?.aborted) throw new DOMException('أُلغيت العملية', 'AbortError');
      const file = inputs[i];
      const tree = file.format === 'json' ? decodeJson(file.bytes) : decodeXml(file.bytes);
      const rows = tableify(tree); // يرفض بوضوح إن لم تكن جدولية
      const sheet = trimSheet({ name: baseName(file.name) || 'ورقة1', rows });
      let bytes: Uint8Array;
      if (target === 'csv') {
        bytes = encodeCsv(sheet, delimiter);
      } else {
        bytes = encodeBook({ sheets: [sheet] }, target);
      }
      onProgress?.({
        percent: Math.round(((i + 1) / inputs.length) * 100),
        stage: `بناء الجداول (${i + 1}/${inputs.length})`,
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
