/**
 * محرك دمج الصور في PDF (المرحلة 1): صور متعددة (6 نقطية + SVG) → ملف PDF واحد
 * عبر pdf-lib — صفحة لكل صورة بمقاسها الأصلي، وترتيب المشاركة/الاختيار محفوظ.
 * وزن المسار 3 — جسر من محور الصور إلى محور التخطيط الثابت.
 */
import { PDFDocument } from 'pdf-lib';
import type { ConversionFile, FormatHandler } from '../../core/graph/types';
import { baseName, mimeFor } from '../../core/graph/formats';
import { decodeToRaw, rawToCanvasBlob, batchProgress } from './imageCanvas';

export const imagesToPdfHandler: FormatHandler = {
  id: 'images-to-pdf-lib',
  cost: 3,
  tier: 'direct',
  from: ['jpg', 'png', 'webp', 'bmp', 'gif', 'tiff', 'svg'],
  to: ['pdf'],
  supportsBatch: true,
  convert: async (inputs, _target, _options, onProgress, signal) => {
    if (inputs.length === 0) throw new Error('لا توجد صور لدمجها في PDF');
    const pdf = await PDFDocument.create();
    pdf.setProducer('أومني كونفرتر — المرحلة 1');
    pdf.setCreationDate(new Date());

    for (let i = 0; i < inputs.length; i++) {
      if (signal?.aborted) throw new DOMException('أُلغيت العملية', 'AbortError');
      const file = inputs[i];

      // JPG/PNG تُضمَّن مباشرة بأصلها (أسرع وبلا إعادة ضغط)؛ الباقي يُصيَّر
      if (file.format === 'jpg' || file.format === 'png') {
        const embed = file.format === 'jpg'
          ? await pdf.embedJpg(file.bytes)
          : await pdf.embedPng(file.bytes);
        const page = pdf.addPage([embed.width, embed.height]);
        page.drawImage(embed, { x: 0, y: 0, width: embed.width, height: embed.height });
      } else {
        const raw = file.format === 'svg' ? await decodeSvgForPdf(file) : await decodeToRaw(file);
        const blob = await rawToCanvasBlob(raw, 'image/png', {});
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const embed = await pdf.embedPng(bytes);
        const page = pdf.addPage([embed.width, embed.height]);
        page.drawImage(embed, { x: 0, y: 0, width: embed.width, height: embed.height });
      }
      onProgress?.(batchProgress(i + 1, inputs.length, 'دمج الصور في PDF'));
    }

    if (pdf.getPageCount() === 0) throw new Error('لم تُضف أي صفحة إلى PDF');
    const bytes = await pdf.save();
    const first = inputs[0];
    const label = inputs.length === 1 ? baseName(first.name) : `${baseName(first.name)}-و${inputs.length - 1}صور`;
    return [
      {
        name: `${label}.pdf`,
        format: 'pdf',
        mime: mimeFor('pdf'),
        bytes: new Uint8Array(bytes),
      },
    ];
  },
};

/** فك SVG إلى RawImage لغرض التضمين (نفس مسار التصيير بدقة مضاعفة) */
async function decodeSvgForPdf(file: ConversionFile) {
  const { svgRenderHelper } = await import('./svgRenderHelper');
  return svgRenderHelper(file);
}
