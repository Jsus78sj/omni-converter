/**
 * كودك النص العادي TXT — المرحلة 3
 * الكتابة: العناوين مع خط سفلي، القوائم برموزها، الجداول أعمدة نصية.
 * القراءة: كل سطر غير فارغ فقرة مستقلة (سلوك قابل للتوقع لبيانات سطرية).
 */
import type { DocumentModel, DocBlock } from './docModel';
import { documentToPlain, runsToText, textToRuns } from './docModel';

/** ترميز مستند إلى نص TXT */
export function encodeTxt(doc: DocumentModel): string {
  return documentToPlain(doc).replace(/\n{3,}/g, '\n\n') + '\n';
}

/** فك نص TXT إلى مستند: كل سطر غير فارغ فقرة */
export function decodeTxt(text: string): DocumentModel {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = clean.replace(/\r\n?/g, '\n').split('\n');
  const blocks: DocBlock[] = [];
  for (const line of lines) {
    if (line.trim() === '') continue;
    blocks.push({ type: 'paragraph', runs: textToRuns(line.replace(/\t/g, '    ')) });
  }
  return { blocks };
}

/** مساعد قوائم للمكتبك التالية */
export { runsToText };
