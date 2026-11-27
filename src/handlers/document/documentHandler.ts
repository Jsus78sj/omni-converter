/**
 * محرك المستندات الموحد (المرحلة 3): 9 صيغ × 8 أهداف = 72 مساراً مباشراً
 * TXT · MD · HTML · MHTML · DOCX · RTF · ODT · EPUB · PDF
 * فك المصدر إلى DocumentModel (كتل دلالية) ثم ترميز الهدف.
 * PDF: قراءة عبر pdfjs، وكتابة عبر الجسر العربي الأصلي (أندرويد) أو html2canvas (ويب).
 */
import type { ConversionFile, FormatHandler } from '../../core/graph/types';
import { baseName, extensionFor, mimeFor } from '../../core/graph/formats';
import { decodeTxt, encodeTxt } from './txtCodec';
import { decodeMd, encodeMd } from './mdCodec';
import { decodeHtml, encodeHtml } from './htmlCodec';
import { decodeMhtml, encodeMhtml } from './mhtmlCodec';
import { decodeDocx, encodeDocx } from './docxCodec';
import { decodeOdt, encodeOdt } from './odtCodec';
import { decodeEpub, encodeEpub } from './epubCodec';
import { decodeRtf, encodeRtf } from './rtfCodec';
import { pdfToDocument, documentToPdf } from './pdfBridge';
import type { DocumentModel } from './docModel';

const DOC_FORMATS = ['txt', 'md', 'html', 'mhtml', 'docx', 'rtf', 'odt', 'epub', 'pdf'] as const;
type DocFormat = (typeof DOC_FORMATS)[number];

function decodeText(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

/** فك أي مصدر مستند إلى DocumentModel — مستخدمة أيضاً من جسور المرحلة 4 */
export async function decodeDocument(file: ConversionFile): Promise<DocumentModel> {
  switch (file.format) {
    case 'txt':
      return decodeTxt(decodeText(file.bytes));
    case 'md':
      return decodeMd(decodeText(file.bytes));
    case 'html':
      return decodeHtml(decodeText(file.bytes));
    case 'mhtml':
      return decodeMhtml(decodeText(file.bytes));
    case 'rtf':
      return decodeRtf(decodeText(file.bytes));
    case 'docx':
      return decodeDocx(file.bytes);
    case 'odt':
      return decodeOdt(file.bytes);
    case 'epub':
      return decodeEpub(file.bytes);
    case 'pdf':
      return pdfToDocument(file.bytes);
    default:
      throw new Error(`مصدر مستند غير مدعوم: ${file.format}`);
  }
}

/** ترميز DocumentModel إلى صيغة الهدف — مستخدمة أيضاً من جسور المرحلة 4 */
export async function encodeDocument(doc: DocumentModel, target: DocFormat): Promise<Uint8Array> {
  switch (target) {
    case 'txt':
      return new TextEncoder().encode(encodeTxt(doc));
    case 'md':
      return new TextEncoder().encode(encodeMd(doc));
    case 'html':
      return new TextEncoder().encode(encodeHtml(doc));
    case 'mhtml':
      return new TextEncoder().encode(encodeMhtml(doc));
    case 'rtf':
      return new TextEncoder().encode(encodeRtf(doc));
    case 'docx':
      return encodeDocx(doc);
    case 'odt':
      return encodeOdt(doc);
    case 'epub':
      return encodeEpub(doc);
    case 'pdf':
      return documentToPdf(doc);
    default:
      throw new Error(`هدف مستند غير مدعوم: ${target}`);
  }
}

export const documentHandler: FormatHandler = {
  id: 'document-hub-engine',
  cost: 1,
  tier: 'direct',
  from: [...DOC_FORMATS],
  to: [...DOC_FORMATS],
  supportsBatch: true,
  convert: async (inputs, target, _options, onProgress, signal) => {
    if (!DOC_FORMATS.includes(target as DocFormat)) {
      throw new Error(`هدف غير مدعوم في محرك المستندات: ${target}`);
    }
    const outputs: ConversionFile[] = [];
    for (let i = 0; i < inputs.length; i++) {
      if (signal?.aborted) throw new DOMException('أُلغيت العملية', 'AbortError');
      const file = inputs[i];
      const doc = await decodeDocument(file);
      const bytes = await encodeDocument(doc, target as DocFormat);
      onProgress?.({
        percent: Math.round(((i + 1) / inputs.length) * 100),
        stage: `تحويل المستندات (${i + 1}/${inputs.length})`,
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
