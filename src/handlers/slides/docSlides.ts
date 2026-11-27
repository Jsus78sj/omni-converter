/**
 * جسور مستند↔شرائح — المرحلة 4
 * docToDeck: عناوين h1 تبدأ شرائح، h2+ والفقرات والقوائم نقاط،
 * الجداول أسطر "خلية | خلية" (8 نقاط كحد أقصى للشريحة ثم استمرار)،
 * الاقتباس بنقطة مائلة، والشيفرة نص خام.
 * deckToDoc: كل شريحة عنوان h1 + نقاطها قائمة نقطية + ملاحظات فقرة.
 */
import type { DocumentModel, DocBlock, TextRun } from '../document/docModel';
import { runsToText, textToRuns, documentTitle } from '../document/docModel';
import type { SlideDeck, Slide, SlideBullet } from './slideModel';
import { emptySlide, MAX_BULLETS_PER_SLIDE } from './slideModel';

/** مستند → عرض: كل عنوان مستوى 1 شريحة جديدة */
export function docToDeck(doc: DocumentModel, sourceName: string): SlideDeck {
  const slides: Slide[] = [];
  let current: Slide | null = null;
  const deckTitle = documentTitle(doc, baseNameOf(sourceName));

  const newSlide = (title: TextRun[]): Slide => {
    const slide = emptySlide(title);
    slides.push(slide);
    current = slide;
    return slide;
  };
  const addBullet = (runs: TextRun[], level = 0, italic = false): void => {
    if (!current) current = newSlide([{ text: deckTitle }]);
    if (current.bullets.length >= MAX_BULLETS_PER_SLIDE) {
      // استمرار على شريحة جديدة بنفس العنوان + (تابع)
      current = newSlide([{ ...current.title[0], text: runsToText(current.title) + ' (تابع)' }]);
    }
    current.bullets.push({ runs: italic ? runs.map((r) => ({ ...r, italic: true })) : runs, level });
  };

  if (doc.title) {
    const slide = newSlide([{ text: doc.title }]);
    slide.bullets.push({ runs: textToRuns('المصدر: ' + sourceName) });
    current = slide;
  }

  for (const block of doc.blocks) {
    switch (block.type) {
      case 'heading':
        if (block.level === 1 || !current) {
          newSlide(block.runs);
        } else {
          // عنوان فرعي: نقطة غامقة
          addBullet(block.runs.map((r) => ({ ...r, bold: true })));
        }
        break;
      case 'paragraph':
        addBullet(block.runs);
        break;
      case 'list-item':
        addBullet(block.runs, 0);
        break;
      case 'quote':
        addBullet(block.runs, 0, true);
        break;
      case 'code':
        addBullet(textToRuns(block.text), 1);
        break;
      case 'table': {
        for (const row of block.rows) {
          addBullet(textToRuns(row.join(' | ')));
        }
        break;
      }
      case 'divider':
        break;
    }
  }
  if (slides.length === 0) slides.push(emptySlide(textToRuns(deckTitle)));
  return { title: deckTitle, slides };
}

function baseNameOf(name: string): string {
  return name.replace(/\.[^.]+$/, '') || 'عرض';
}

/** عرض → مستند: كل شريحة عنوان مستوى 1 ونقاطها قائمة */
export function deckToDoc(deck: SlideDeck): DocumentModel {
  const blocks: DocBlock[] = [];
  for (const slide of deck.slides) {
    blocks.push({ type: 'heading', level: 1, runs: slide.title });
    for (const bullet of slide.bullets) {
      blocks.push({ type: 'list-item', ordered: false, index: 1, runs: bullet.runs });
    }
    if (slide.notes) {
      blocks.push({ type: 'quote', runs: textToRuns('ملاحظات المتحدث: ' + slide.notes) });
    }
  }
  return { title: deck.title, blocks };
}

/** نقطتان بسيطتان (للاختبارات) */
export function bulletOf(text: string, level = 0): SlideBullet {
  return { runs: textToRuns(text), level };
}
