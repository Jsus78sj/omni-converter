/**
 * محرك البيانات المهيكلة (المرحلة 2): JSON ↔ XML (شجرة↔شجرة عامة)
 * يحفظ البنية الكاملة: الكائنات والمصفوفات والخصائص (@_) والقيم الرقمية.
 * وزن المسار 1 — مباشر داخل محور البيانات.
 */
import type { ConversionFile, FormatHandler } from '../../core/graph/types';
import { baseName, extensionFor, mimeFor } from '../../core/graph/formats';
import { decodeJson, decodeXml, encodeJson, encodeXml } from './xmlCodec';

export const structuredHandler: FormatHandler = {
  id: 'data-tree-jsonxml',
  cost: 1,
  tier: 'direct',
  from: ['json', 'xml'],
  to: ['json', 'xml'],
  supportsBatch: true,
  convert: async (inputs, target, _options, onProgress, signal) => {
    const outputs: ConversionFile[] = [];
    for (let i = 0; i < inputs.length; i++) {
      if (signal?.aborted) throw new DOMException('أُلغيت العملية', 'AbortError');
      const file = inputs[i];
      // فك المصدر إلى شجرة عامة ثم ترميز الهدف (json→json غير موجود في الرسم)
      const tree =
        file.format === 'json'
          ? decodeJson(file.bytes)
          : decodeXml(file.bytes);
      const bytes = target === 'json' ? encodeJson(tree) : encodeXml(tree, 'root');
      onProgress?.({
        percent: Math.round(((i + 1) / inputs.length) * 100),
        stage: `تحويل البيانات المهيكلة (${i + 1}/${inputs.length})`,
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
