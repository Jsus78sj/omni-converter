/**
 * النموذج الموحد لمحور الشرائح (SLIDES_HUB) — المرحلة 4
 * كل صيغ العروض (PPTX/ODP) تُفكّ إلى SlideDeck وتُرمَّز منه،
 * والجسور العابرة (مستند↔شرائح، جداول→شرائح) تتحرك عبر هذا الملف فقط.
 */
import type { TextRun } from '../document/docModel';
import { isArabicText } from '../document/docModel';

/** سطر نقطة داخل شريحة (فقرة بمقاطع منسقة ومستوى إزاحة) */
export interface SlideBullet {
  runs: TextRun[];
  level?: number;
}

/** شريحة واحدة: عنوان + نقاط + ملاحظات متحدث اختيارية */
export interface Slide {
  title: TextRun[];
  bullets: SlideBullet[];
  notes?: string;
}

/** عرض كامل: تسلسل شرائح + عنوان عام */
export interface SlideDeck {
  title?: string;
  slides: Slide[];
}

/** شريحة فارغة بعنوان */
export function emptySlide(title: TextRun[]): Slide {
  return { title, bullets: [] };
}

/** نص مقاطع إلى سلسلة */
export function runsText(runs: TextRun[]): string {
  return runs.map((r) => r.text).join('');
}

/** هل العرض عربي الغالب؟ (لضبط rtl في المخرجات) */
export function deckDirection(deck: SlideDeck): 'rtl' | 'ltr' {
  const text = deck.slides
    .map((s) => runsText(s.title) + ' ' + s.bullets.map((b) => runsText(b.runs)).join(' ') + ' ' + (s.notes ?? ''))
    .join('\n');
  return isArabicText(text) ? 'rtl' : 'ltr';
}

/** نص الشريحة كاملاً (للفحص والتحويلات) */
export function slideToText(slide: Slide): string {
  const lines = [runsText(slide.title)];
  for (const bullet of slide.bullets) lines.push(bullet.level ? '  ' + runsText(bullet.runs) : runsText(bullet.runs));
  if (slide.notes) lines.push('(ملاحظات: ' + slide.notes + ')');
  return lines.join('\n');
}

/** الحد الأقصى للنقاط في الشريحة الواحدة (يستخدمه جسر مستند→شرائح) */
export const MAX_BULLETS_PER_SLIDE = 8;
