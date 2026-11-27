/**
 * النموذج الموحد لمحور المستندات (DOC_HUB) — المرحلة 3
 * كل الصيغ التسع (txt/md/html/mhtml/docx/rtf/odt/epub/pdf) تُفكّ إلى DocumentModel
 * (تدفق كتل: عناوين، فقرات، قوائم، جداول، اقتباسات، شيفرة) ثم تُرمَّز للهدف.
 * هذا هو تمثيل الجسر العربي: العناوين دلالية والاتجاه يُكتشف آلياً.
 */

/** مقطع نصي منسق داخل كتلة */
export interface TextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  /** رابط تشعبي (هدف) إن كان المقطع رابطاً */
  link?: string;
}

/** كتلة واحدة في تدفق المستند */
export type DocBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; runs: TextRun[] }
  | { type: 'paragraph'; runs: TextRun[] }
  | { type: 'list-item'; ordered: boolean; index: number; runs: TextRun[] }
  | { type: 'code'; text: string }
  | { type: 'quote'; runs: TextRun[] }
  | { type: 'table'; rows: string[][]; header: boolean }
  | { type: 'divider' };

export interface DocumentModel {
  title?: string;
  blocks: DocBlock[];
}

const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const LATIN_RE = /[A-Za-z]/g;

/** هل النص عربي الغالب؟ (نسبة الحروف العربية على اللاتينية) */
export function isArabicText(text: string): boolean {
  const ar = (text.match(ARABIC_RE) ?? []).length;
  const la = (text.match(LATIN_RE) ?? []).length;
  return ar > 0 && ar >= la;
}

/** نص كتلة واحدة (لحساب الاتجاه) */
function blockText(block: DocBlock): string {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
    case 'quote':
      return runsToText(block.runs);
    case 'list-item':
      return runsToText(block.runs);
    case 'code':
      return block.text;
    case 'table':
      return block.rows.map((r) => r.join(' ')).join('\n');
    case 'divider':
      return '---';
  }
}

/** اتجاه المستند الكلي: عربي إن غلب في مجموع النصوص */
export function documentDirection(doc: DocumentModel): 'rtl' | 'ltr' {
  return isArabicText(doc.blocks.map(blockText).join('\n')) ? 'rtl' : 'ltr';
}

/** دمج المقاطع إلى نص خام */
export function runsToText(runs: TextRun[]): string {
  return runs.map((r) => r.text).join('');
}

/** نص خام إلى مقطع واحد */
export function textToRuns(text: string): TextRun[] {
  return text === '' ? [] : [{ text }];
}

/** تحويل بسيط لسطر إلى مقاطع (بلا تنسيق) */
export function plainParagraph(text: string): DocBlock {
  return { type: 'paragraph', runs: textToRuns(text) };
}

/** نص المستند كاملاً (لأهداف txt والفحص) */
export function documentToPlain(doc: DocumentModel): string {
  const lines: string[] = [];
  for (const block of doc.blocks) {
    switch (block.type) {
      case 'heading':
        lines.push(runsToText(block.runs));
        lines.push('='.repeat(Math.min(Math.max(runsToText(block.runs).length, 4), 48)));
        break;
      case 'paragraph':
      case 'quote':
        lines.push(runsToText(block.runs));
        break;
      case 'list-item':
        lines.push(`${block.ordered ? `${block.index}. ` : '- '}${runsToText(block.runs)}`);
        break;
      case 'code':
        lines.push(block.text);
        break;
      case 'table':
        for (const row of block.rows) lines.push(row.join(' | '));
        break;
      case 'divider':
        lines.push('──────────');
        break;
    }
  }
  return lines.join('\n');
}

/** عنوان أول مستند (لـ dc:title وخيارات أخرى) أو نص افتراضي */
export function documentTitle(doc: DocumentModel, fallback = 'مستند'): string {
  if (doc.title && doc.title.trim() !== '') return doc.title.trim();
  const heading = doc.blocks.find((b) => b.type === 'heading');
  if (heading) {
    const text = runsToText(heading.runs).trim();
    if (text !== '') return text;
  }
  return fallback;
}
