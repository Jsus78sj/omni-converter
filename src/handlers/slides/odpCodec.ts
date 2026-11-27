/**
 * كودك ODP (OpenDocument Presentation) عبر fflate — المرحلة 4
 * الكتابة: حزمة ODF صحيحة — mimetype بلا ضغط أولاً، manifest، content.xml
 * (office:presentation → draw:page → draw:frame/draw:text-box → text:p)،
 * styles.xml بصفحة رئيسية Standard وتخطيط صفحة 16:9 (28×15.75سم)،
 * وملاحظات المتحدث presentation:notes، واتجاه rtl عبر أنماط فقرات تلقائية.
 * القراءة: مشي محافظ على draw:page — أول إطار نصي: أول فقرة عنوان
 * (أو text:h) والبقية نقاط؛ والإطارات التالية تُلحق كنقاط.
 */
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import type { SlideDeck, Slide } from './slideModel';
import { deckDirection, runsText, emptySlide } from './slideModel';
import type { TextRun } from '../document/docModel';
import { parseOrdered, tagOf, childrenOf, textOf } from '../document/xmlOrdered';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ─── الكتابة ─────────────────────────────────────────────────────────

/** فقرة مع نمط تلقائي يحمل الغامق/المائل/الإزاحة/الاتجاه */
function odpParagraph(
  runs: TextRun[],
  rtl: boolean,
  level: number,
  auto: Map<string, string>,
  bold = false,
  italic = false,
): string {
  // خصائص فقرية مقابل خصائص نصية (توقيع ODF)
  const paraProps: string[] = [];
  const textProps: string[] = [];
  if (bold) textProps.push('fo:font-weight="bold"');
  if (italic) textProps.push('fo:font-style="italic"');
  if (rtl) paraProps.push('fo:text-direction="rtl"');
  if (level > 0) paraProps.push(`fo:margin-left="${level}cm"`);
  let styleName = '';
  if (paraProps.length > 0 || textProps.length > 0) {
    const key = paraProps.join('|') + '§' + textProps.join('|');
    let name = auto.get(key);
    if (!name) {
      name = `P${auto.size + 1}`;
      auto.set(key, name);
    }
    styleName = ` text:style-name="${name}"`;
  }
  const body = runs.map((r) => escapeXml(r.text)).join('');
  return `<text:p${styleName}>${body}</text:p>`;
}

/** XML لصفحة عرض واحدة */
function drawPageXml(slide: Slide, index: number, rtl: boolean, auto: Map<string, string>): string {
  const title = runsText(slide.title);
  // gr1: نمط رسم شفاف يمنع التعبئة الزرقاء الافتراضية في Impress
  const titleFrame =
    `<draw:frame draw:style-name="gr1" svg:x="1cm" svg:y="1.2cm" svg:width="26cm" svg:height="2.6cm">` +
    `<draw:text-box>` +
    odpParagraph([{ text: title }], rtl, 0, auto, true) +
    `</draw:text-box></draw:frame>`;
  const bullets = slide.bullets
    .map((b) => odpParagraph([{ text: '• ' + runsText(b.runs) }], rtl, b.level ?? 0, auto))
    .join('');
  const bulletsFrame =
    `<draw:frame draw:style-name="gr1" svg:x="2cm" svg:y="4.4cm" svg:width="24cm" svg:height="10cm">` +
    `<draw:text-box>${bullets || odpParagraph([{ text: '' }], rtl, 0, auto)}</draw:text-box></draw:frame>`;
  const notes = slide.notes
    ? `<presentation:notes><draw:frame draw:style-name="gr1" svg:x="0cm" svg:y="0cm" svg:width="13cm" svg:height="10cm">` +
      `<draw:text-box>${odpParagraph([{ text: slide.notes }], rtl, 0, auto)}</draw:text-box></draw:frame></presentation:notes>`
    : '';
  return (
    `<draw:page draw:name="صفحة${index}" draw:master-page-name="Standard" draw:style-name="dp1">` +
    titleFrame +
    bulletsFrame +
    notes +
    `</draw:page>`
  );
}

/** ترميز عرض إلى بايتات ODP */
export function encodeOdp(deck: SlideDeck): Uint8Array {
  const rtl = deckDirection(deck) === 'rtl';
  const auto = new Map<string, string>(); // خصائص فقرة → اسم نمط تلقائي
  const slides = deck.slides.length > 0 ? deck.slides : [emptySlide([{ text: deck.title ?? 'عرض' }])];
  const pages = slides.map((s, i) => drawPageXml(s, i + 1, rtl, auto)).join('');

  const autoStyles = [...auto.entries()]
    .map(([key, name]) => {
      const [paraProps, textProps] = key.split('§');
      return (
        `<style:style style:name="${name}" style:family="paragraph">` +
        (paraProps ? `<style:paragraph-properties ${paraProps}/>` : '') +
        (textProps ? `<style:text-properties ${textProps}/>` : '') +
        `</style:style>`
      );
    })
    .join('');

  const contentXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<office:document-content ` +
    `xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" ` +
    `xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" ` +
    `xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" ` +
    `xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0" ` +
    `xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" ` +
    `xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" ` +
    `xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">` +
    `<office:automatic-styles>${autoStyles}` +
    `<style:style style:name="dp1" style:family="drawing-page"><style:drawing-page-properties draw:fill="none"/></style:style>` +
    `<style:style style:name="gr1" style:family="graphic"><style:graphic-properties draw:fill="none" draw:stroke="none"/></style:style>` +
    `</office:automatic-styles>` +
    `<office:body><office:presentation>${pages}</office:presentation></office:body>` +
    `</office:document-content>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<office:document-styles ` +
    `xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" ` +
    `xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" ` +
    `xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" ` +
    `xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" office:version="1.2">` +
    `<office:automatic-styles>` +
    `<style:page-layout style:name="PM1">` +
    `<style:page-layout-properties fo:page-width="28cm" fo:page-height="15.75cm" fo:margin-top="0cm" fo:margin-bottom="0cm" fo:margin-left="0cm" fo:margin-right="0cm" style:print-orientation="landscape"/>` +
    `</style:page-layout>` +
    `</office:automatic-styles>` +
    `<office:master-styles>` +
    `<style:master-page style:name="Standard" style:page-layout-name="PM1" draw:style-name="dp1"/>` +
    `</office:master-styles>` +
    `</office:document-styles>`;

  const title = deck.title ?? 'عرض تقديمي';
  const metaXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" ` +
    `xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2">` +
    `<office:meta><dc:title>${escapeXml(title)}</dc:title></office:meta>` +
    `</office:document-meta>`;

  const manifestXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">` +
    `<manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.presentation"/>` +
    `<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>` +
    `<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>` +
    `<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>` +
    `</manifest:manifest>`;

  return zipSync(
    {
      mimetype: [strToU8('application/vnd.oasis.opendocument.presentation'), { level: 0 }],
      'META-INF/manifest.xml': strToU8(manifestXml),
      'content.xml': strToU8(contentXml),
      'styles.xml': strToU8(stylesXml),
      'meta.xml': strToU8(metaXml),
    },
    { level: 6 },
  );
}

// ─── القراءة ─────────────────────────────────────────────────────────

/** فك بايتات ODP إلى عرض */
export function decodeOdp(bytes: Uint8Array): SlideDeck {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error('ملف ODP غير صالح (ليس حزمة ZIP)');
  }
  const contentXml = files['content.xml'];
  if (!contentXml) throw new Error('ODP بلا content.xml');
  const metaRaw = files['meta.xml'] ? strFromU8(files['meta.xml']) : '';
  const title = metaRaw.match(/<dc:title>([\s\S]*?)<\/dc:title>/)?.[1];

  const nodes = parseOrdered(strFromU8(contentXml));
  const pages: Slide[] = [];

  const findPresentation = (nodes: unknown[]): unknown[] | null => {
    for (const node of nodes) {
      if (tagOf(node) === 'office:document-content') {
        for (const body of childrenOf(node)) {
          if (tagOf(body) === 'office:body') {
            for (const inner of childrenOf(body)) {
              if (tagOf(inner) === 'office:presentation') return childrenOf(inner);
            }
          }
        }
      }
    }
    return null;
  };
  const presentation = findPresentation(nodes);
  if (!presentation) throw new Error('ODP بلا جسم office:presentation');

  for (const pageNode of presentation) {
    if (tagOf(pageNode) !== 'draw:page') continue;
    pages.push(parseDrawPage(pageNode));
  }
  if (pages.length === 0) throw new Error('ODP بلا صفحات مقروءة');
  return { title: title ? decodeXmlText(title) : undefined, slides: pages };
}

/** تحليل draw:page واحدة إلى Slide */
function parseDrawPage(pageNode: unknown): Slide {
  const frames: string[][] = []; // كل إطار نصي: فقراته
  let notes = '';

  const walkPage = (nodes: unknown[], insideNotes: boolean): void => {
    for (const node of nodes) {
      const tag = tagOf(node);
      if (tag === 'presentation:notes') {
        const noteText = collectAllText(childrenOf(node));
        if (noteText.trim() !== '') notes = noteText.trim();
        walkPage(childrenOf(node), true);
        continue;
      }
      if (tag === 'draw:frame' && !insideNotes) {
        // إطار نصي إن كان يحوي draw:text-box
        const hasTextBox = childrenOf(node).some((c) => tagOf(c) === 'draw:text-box');
        if (hasTextBox) {
          const textBox = childrenOf(node).find((c) => tagOf(c) === 'draw:text-box');
          const paragraphs: string[] = [];
          const walk = (list: unknown[]): void => {
            for (const item of list) {
              const itemTag = tagOf(item);
              if (itemTag === 'text:p' || itemTag === 'text:h') paragraphs.push(collectRuns(childrenOf(item)));
              else walk(childrenOf(item));
            }
          };
          walk(childrenOf(textBox));
          frames.push(paragraphs);
        }
        continue;
      }
      walkPage(childrenOf(node), insideNotes);
    }
  };
  walkPage([pageNode], false);

  // أول إطار فيه فقرات: أول فقرة عنوان والبقية نقاط
  const slide: Slide = { title: [{ text: '' }], bullets: [] };
  let titleTaken = false;
  for (const paragraphs of frames) {
    for (let i = 0; i < paragraphs.length; i++) {
      const text = paragraphs[i].trim();
      if (text === '') continue;
      if (!titleTaken) {
        slide.title = [{ text: text.replace(/^•\s*/, '') }];
        titleTaken = true;
        continue;
      }
      slide.bullets.push({ runs: [{ text: text.replace(/^•\s*/, '') }] });
    }
  }
  if (notes !== '') slide.notes = notes;
  return slide;
}

/** جمع نص فقرة (text:span/نص خام) */
function collectRuns(nodes: unknown[]): string {
  let out = '';
  for (const node of nodes) {
    const tag = tagOf(node);
    if (tag === '#text') out += textOf(node);
    else if (tag === 'text:s') out += ' ';
    else if (tag === 'text:line-break' || tag === 'text:tab') out += ' ';
    else out += collectRuns(childrenOf(node));
  }
  return out;
}

/** جمع كل نص في عقدة (للملاحظات) */
function collectAllText(nodes: unknown[]): string {
  let out = '';
  for (const node of nodes) {
    if (tagOf(node) === '#text') out += textOf(node);
    else out += collectAllText(childrenOf(node));
  }
  return out;
}

function decodeXmlText(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}
