/**
 * محرك محور الشرائح وجسور المرحلة 4 — الخمسة معاً:
 * 1) slides-hub-engine: PPTX ↔ ODP بوزن 1 (نفس المحور)
 * 2) doc-to-slides-bridge: 9 مستندات → شرائح بوزن 2 (18 حافة)
 * 3) slides-to-doc-bridge: شرائح → 9 مستندات بوزن 2 (18 حافة)
 * 4) data-to-doc-bridge: 5 جداول → 9 مستندات (تقرير بيانات) بوزن 2 (45 حافة)
 * 5) doc-to-data-bridge: 8 مستندات (بلا PDF) → 5 جداول (استخراج) بوزن 2 (40 حافة)
 * 6) data-to-slides-bridge: 5 جداول → شرائح بوزن 2 (10 حافة)
 */
import type { ConversionFile, FormatHandler } from '../../core/graph/types';
import { baseName, extensionFor, mimeFor } from '../../core/graph/formats';
import { decodePptx, encodePptx } from './pptxCodec';
import { decodeOdp, encodeOdp } from './odpCodec';
import { docToDeck, deckToDoc } from './docSlides';
import { sheetToDoc, docToSheet, sheetToDeck, encodeSheetTarget } from './dataBridges';
import { decodeDocument, encodeDocument } from '../document/documentHandler';
import type { SlideDeck } from './slideModel';
import type { CsvDelimiter } from '../data/csvCodec';

const DOC_FORMATS = ['txt', 'md', 'html', 'mhtml', 'docx', 'rtf', 'odt', 'epub', 'pdf'] as const;
const DATA_FORMATS = ['csv', 'json', 'xml', 'xlsx', 'ods'] as const;
const SLIDE_FORMATS = ['pptx', 'odp'] as const;

function parseDelimiter(options?: Record<string, unknown>): CsvDelimiter {
  const d = options?.delimiter;
  return d === ';' || d === '\t' ? d : ',';
}

/** فك مصدر شرائح */
function decodeSlides(file: ConversionFile): SlideDeck {
  if (file.format === 'pptx') return decodePptx(file.bytes);
  if (file.format === 'odp') return decodeOdp(file.bytes);
  throw new Error(`مصدر شرائح غير مدعوم: ${file.format}`);
}

/** ترميز عرض إلى الهدف */
function encodeSlides(deck: SlideDeck, target: string): Uint8Array {
  if (target === 'pptx') return encodePptx(deck);
  if (target === 'odp') return encodeOdp(deck);
  throw new Error(`هدف شرائح غير مدعوم: ${target}`);
}

/** إخراج قياسي لمحوّل واحد (اسم متسلسل + تقدم) */
async function mapInputs(
  inputs: ConversionFile[],
  target: FormatHandler['to'][number],
  transform: (file: ConversionFile, i: number) => Uint8Array | Promise<Uint8Array>,
  stage: string,
  onProgress?: (p: { percent: number; stage: string }) => void,
  signal?: AbortSignal,
): Promise<ConversionFile[]> {
  const outputs: ConversionFile[] = [];
  for (let i = 0; i < inputs.length; i++) {
    if (signal?.aborted) throw new DOMException('أُلغيت العملية', 'AbortError');
    const file = inputs[i];
    const bytes = await transform(file, i);
    onProgress?.({ percent: Math.round(((i + 1) / inputs.length) * 100), stage: `${stage} (${i + 1}/${inputs.length})` });
    outputs.push({ name: `${baseName(file.name)}.${extensionFor(target)}`, format: target, mime: mimeFor(target), bytes });
  }
  return outputs;
}

/** 1) محور الشرائح الداخلي: pptx ↔ odp */
export const slidesHandler: FormatHandler = {
  id: 'slides-hub-engine',
  cost: 1,
  tier: 'direct',
  from: [...SLIDE_FORMATS],
  to: [...SLIDE_FORMATS],
  supportsBatch: true,
  convert: (inputs, target, _options, onProgress, signal) => {
    if (target !== 'pptx' && target !== 'odp') throw new Error(`هدف غير مدعوم في محور الشرائح: ${target}`);
    return mapInputs(inputs, target, (file) => encodeSlides(decodeSlides(file), target), 'تحويل العروض', onProgress, signal);
  },
};

/** 2) مستندات → شرائح */
export const docSlidesHandler: FormatHandler = {
  id: 'doc-to-slides-bridge',
  cost: 2,
  tier: 'direct',
  from: [...DOC_FORMATS],
  to: [...SLIDE_FORMATS],
  supportsBatch: true,
  convert: (inputs, target, _options, onProgress, signal) => {
    if (target !== 'pptx' && target !== 'odp') throw new Error(`هدف غير مدعوم في جسر مستندات→شرائح: ${target}`);
    return mapInputs(inputs, target, async (file) => encodeSlides(docToDeck(await decodeDocument(file), file.name), target), 'مستند → شرائح', onProgress, signal);
  },
};

/** 3) شرائح → مستندات */
export const slidesDocHandler: FormatHandler = {
  id: 'slides-to-doc-bridge',
  cost: 2,
  tier: 'direct',
  from: [...SLIDE_FORMATS],
  to: [...DOC_FORMATS],
  supportsBatch: true,
  convert: (inputs, target, _options, onProgress, signal) => {
    if (!DOC_FORMATS.includes(target as (typeof DOC_FORMATS)[number])) {
      throw new Error(`هدف غير مدعوم في جسر شرائح→مستندات: ${target}`);
    }
    return mapInputs(inputs, target, async (file) => encodeDocument(deckToDoc(decodeSlides(file)), target as 'docx'), 'شرائح → مستند', onProgress, signal);
  },
};

/** 4) جداول → مستندات (تقرير بيانات) */
export const dataDocHandler: FormatHandler = {
  id: 'data-to-doc-bridge',
  cost: 2,
  tier: 'direct',
  from: [...DATA_FORMATS],
  to: [...DOC_FORMATS],
  supportsBatch: true,
  convert: (inputs, target, options, onProgress, signal) => {
    if (!DOC_FORMATS.includes(target as (typeof DOC_FORMATS)[number])) {
      throw new Error(`هدف غير مدعوم في جسر جداول→مستندات: ${target}`);
    }
    const delimiter = parseDelimiter(options);
    return mapInputs(inputs, target, async (file) => encodeDocument(sheetToDoc(file, delimiter), target as 'docx'), 'بيانات → تقرير', onProgress, signal);
  },
};

/** 5) مستندات → جداول (استخراج الجداول) */
export const docDataHandler: FormatHandler = {
  id: 'doc-to-data-bridge',
  cost: 2,
  tier: 'direct',
  from: DOC_FORMATS.filter((f) => f !== 'pdf'),
  to: [...DATA_FORMATS],
  supportsBatch: true,
  convert: (inputs, target, options, onProgress, signal) => {
    if (!DATA_FORMATS.includes(target as (typeof DATA_FORMATS)[number])) {
      throw new Error(`هدف غير مدعوم في جسر مستندات→جداول: ${target}`);
    }
    const delimiter = parseDelimiter(options);
    return mapInputs(inputs, target, async (file) => encodeSheetTarget(docToSheet(await decodeDocument(file)), target as 'xlsx', delimiter), 'استخراج الجداول', onProgress, signal);
  },
};

/** 6) جداول → شرائح (عرض سجل لكل شريحة) */
export const dataSlidesHandler: FormatHandler = {
  id: 'data-to-slides-bridge',
  cost: 2,
  tier: 'direct',
  from: [...DATA_FORMATS],
  to: [...SLIDE_FORMATS],
  supportsBatch: true,
  convert: (inputs, target, options, onProgress, signal) => {
    if (target !== 'pptx' && target !== 'odp') throw new Error(`هدف غير مدعوم في جسر جداول→شرائح: ${target}`);
    const delimiter = parseDelimiter(options);
    return mapInputs(inputs, target, (file) => encodeSlides(sheetToDeck(file, delimiter), target), 'بيانات → شرائح', onProgress, signal);
  },
};
