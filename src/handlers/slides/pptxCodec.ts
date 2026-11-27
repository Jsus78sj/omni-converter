/**
 * كودك PPTX عبر fflate + fast-xml-parser — المرحلة 4
 * الكتابة: حزمة OOXML صحيحة بالحد الأدنى — [Content_Types].xml، rels،
 * presentation.xml (sldIdLst)، slideMaster1 + slideLayout1 (نوع blank) + theme1،
 * وكل شريحة شكلان: عنوان ونقاط (أشكال عادية لا تعتمد على placeholders)،
 * مع rtl="1" وbuChar حقيقية للنقاط العربية، ومقاس 16:9 (12192000×6858000 EMU).
 * القراءة: ترتيب الشرائح من sldIdLst عبر presentation.xml.rels، والعنوان من
 * أول شكل بعنصر a:ph من نوع title/ctrTitle أو أول شكل على الإطلاق.
 * الملاحظات (notes) لا تُكتب في PPTX (تتطلب notesMaster) — تُحفظ وتُقرأ في ODP.
 */
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import type { SlideDeck, Slide, SlideBullet } from './slideModel';
import { deckDirection, runsText, emptySlide } from './slideModel';
import type { TextRun } from '../document/docModel';
import { parseOrdered, tagOf, childrenOf, textOf } from '../document/xmlOrdered';

// ─── الكتابة ─────────────────────────────────────────────────────────

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** XML لمقطع نصي مع خصائصه */
function runXml(run: TextRun, size: number, lang: string): string {
  const props =
    ` lang="${lang}"` +
    (run.bold ? ' b="1"' : '') +
    (run.italic ? ' i="1"' : '') +
    (run.link ? '' : '');
  const fill = run.link
    ? `<a:solidFill><a:srgbClr val="2563EB"/></a:solidFill>`
    : '';
  const text = run.link ? `${run.text} (${run.link})` : run.text;
  return `<a:r><a:rPr${props} sz="${size}"${run.link ? ' u="sng"' : ''}>${fill}<a:latin typeface="Segoe UI"/><a:cs typeface="Segoe UI"/></a:rPr><a:t>${escapeXml(text)}</a:t></a:r>`;
}

/** فقرة نقطة: rtl عند العربية مع حرف نقطي حقيقي */
function bulletXml(bullet: SlideBullet, rtl: boolean, size: number): string {
  const level = Math.min(bullet.level ?? 0, 4);
  const marL = 342900 * (level + 1);
  const pPr = rtl
    ? `<a:pPr rtl="1" marL="${marL}" indent="-342900"><a:buFont typeface="Arial"/><a:buChar char="•"/></a:pPr>`
    : `<a:pPr marL="${marL}" indent="-342900"><a:buFont typeface="Arial"/><a:buChar char="•"/></a:pPr>`;
  const runs = bullet.runs.length > 0 ? bullet.runs.map((r) => runXml(r, size, rtl ? 'ar-SA' : 'en-US')).join('') : `<a:r><a:rPr lang="${rtl ? 'ar-SA' : 'en-US'}" sz="${size}"/><a:t></a:t></a:r>`;
  return `<a:p>${pPr}${runs}</a:p>`;
}

/** شكل نصي عادي (بلا placeholder) */
function textShape(
  id: number,
  name: string,
  x: number,
  y: number,
  cx: number,
  cy: number,
  paragraphs: string[],
  anchor: string,
): string {
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
    `<p:txBody><a:bodyPr wrap="square" anchor="${anchor}"><a:normAutofit/></a:bodyPr>` +
    `<a:lstStyle/>${paragraphs.join('')}</p:txBody></p:sp>`
  );
}

/** XML لشريحة واحدة */
function slideXml(slide: Slide, rtl: boolean, index: number): string {
  const lang = rtl ? 'ar-SA' : 'en-US';
  const titleParas = [
    rtl
      ? `<a:p><a:pPr rtl="1" algn="ctr"/><a:r><a:rPr lang="${lang}" b="1" sz="3200"><a:latin typeface="Segoe UI"/><a:cs typeface="Segoe UI"/></a:rPr><a:t>${escapeXml(runsText(slide.title))}</a:t></a:r></a:p>`
      : `<a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="${lang}" b="1" sz="3200"><a:latin typeface="Segoe UI"/><a:cs typeface="Segoe UI"/></a:rPr><a:t>${escapeXml(runsText(slide.title))}</a:t></a:r></a:p>`,
  ];
  const bullets = slide.bullets.map((b) => bulletXml(b, rtl, 1800));
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<p:sld ${NS}><p:cSld><p:spTree>` +
    `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>` +
    textShape(2, `عنوان ${index}`, 838200, 609600, 10515600, 1143000, titleParas, 'ctr') +
    textShape(3, `نقاط ${index}`, 1085850, 1905000, 10020300, 4343400, bullets.length > 0 ? bullets : [`<a:p><a:pPr${rtl ? ' rtl="1"' : ''}/><a:endParaRPr lang="${lang}"/></a:p>`], 't') +
    `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
  );
}

const THEME_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
  `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="أومني">` +
  `<a:themeElements>` +
  `<a:clrScheme name="أومني"><a:dk1><a:srgbClr val="1A1A1A"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>` +
  `<a:dk2><a:srgbClr val="334155"/></a:dk2><a:lt2><a:srgbClr val="F1F5F9"/></a:lt2>` +
  `<a:accent1><a:srgbClr val="4F46E5"/></a:accent1><a:accent2><a:srgbClr val="0EA5E9"/></a:accent2>` +
  `<a:accent3><a:srgbClr val="10B981"/></a:accent3><a:accent4><a:srgbClr val="F59E0B"/></a:accent4>` +
  `<a:accent5><a:srgbClr val="EF4444"/></a:accent5><a:accent6><a:srgbClr val="8B5CF6"/></a:accent6>` +
  `<a:hlink><a:srgbClr val="2563EB"/></a:hlink><a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink></a:clrScheme>` +
  `<a:fontScheme name="أومني"><a:majorFont><a:latin typeface="Segoe UI"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>` +
  `<a:minorFont><a:latin typeface="Segoe UI"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>` +
  `<a:fmtScheme name="أومني">` +
  `<a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>` +
  `<a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="28575"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>` +
  `<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>` +
  `<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>` +
  `</a:fmtScheme></a:themeElements></a:theme>`;

const MASTER_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
  `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="lt1"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` +
  `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>` +
  `<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>` +
  `<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>` +
  `<p:txStyles><p:titleStyle><a:lvl1pPr algn="ctr"><a:defRPr sz="3200" b="1"/></a:lvl1pPr></p:titleStyle>` +
  `<p:bodyStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:bodyStyle>` +
  `<p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles>` +
  `</p:sldMaster>`;

const LAYOUT_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
  `<p:sldLayout ${NS} type="blank"><p:cSld name="فارغ">` +
  `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree>` +
  `</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

/** ترميز عرض إلى بايتات PPTX */
export function encodePptx(deck: SlideDeck): Uint8Array {
  const rtl = deckDirection(deck) === 'rtl';
  const slides = deck.slides.length > 0 ? deck.slides : [emptySlide([{ text: deck.title ?? 'عرض' }])];

  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>` +
        `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>` +
        `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>` +
        `<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>` +
        slides
          .map(
            (_, i) =>
              `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
          )
          .join('') +
        `</Types>`,
    ),
    '_rels/.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>` +
        `</Relationships>`,
    ),
    'ppt/presentation.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<p:presentation ${NS}>` +
        `<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
        `<p:sldIdLst>${slides
          .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`)
          .join('')}</p:sldIdLst>` +
        `<p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/>` +
        `</p:presentation>`,
    ),
    'ppt/_rels/presentation.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>` +
        slides
          .map(
            (_, i) =>
              `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
          )
          .join('') +
        `</Relationships>`,
    ),
    'ppt/slideMasters/slideMaster1.xml': strToU8(MASTER_XML),
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>` +
        `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>` +
        `</Relationships>`,
    ),
    'ppt/slideLayouts/slideLayout1.xml': strToU8(LAYOUT_XML),
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>` +
        `</Relationships>`,
    ),
    'ppt/theme/theme1.xml': strToU8(THEME_XML),
  };
  slides.forEach((slide, i) => {
    files[`ppt/slides/slide${i + 1}.xml`] = strToU8(slideXml(slide, rtl, i + 1));
    files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>` +
        `</Relationships>`,
    );
  });
  return zipSync(files, { level: 6 });
}

// ─── القراءة ─────────────────────────────────────────────────────────

/** فك بايتات PPTX إلى عرض */
export function decodePptx(bytes: Uint8Array): SlideDeck {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error('ملف PPTX غير صالح (ليس حزمة ZIP)');
  }
  const presXml = files['ppt/presentation.xml'];
  if (!presXml) throw new Error('PPTX بلا presentation.xml');

  // ترتيب الشرائح: sldIdLst → rels
  const rels = new Map<string, string>();
  const relsFile = files['ppt/_rels/presentation.xml.rels'];
  if (relsFile) {
    const relNodes = parseOrdered(strFromU8(relsFile));
    const collect = (nodes: unknown[]): void => {
      for (const node of nodes) {
        if (tagOf(node) === 'Relationship') {
          const id = attr(node, 'Id');
          const target = attr(node, 'Target');
          if (id && target) rels.set(id, target);
        } else collect(childrenOf(node));
      }
    };
    collect(relNodes);
  }

  const pres = parseOrdered(strFromU8(presXml));
  const slideTargets: string[] = [];
  const walkPres = (nodes: unknown[]): void => {
    for (const node of nodes) {
      const tag = tagOf(node);
      if (tag === 'p:sldId') {
        const rid = attr(node, 'r:id');
        const target = rid ? rels.get(rid) : undefined;
        if (target) slideTargets.push(target);
      } else walkPres(childrenOf(node));
    }
  };
  walkPres(pres);

  // عنوان العرض من docProps/core.xml إن وجد
  let deckTitle: string | undefined;
  const coreFile = files['docProps/core.xml'];
  if (coreFile) {
    deckTitle = strFromU8(coreFile).match(/<dc:title>([\s\S]*?)<\/dc:title>/)?.[1] || undefined;
  }

  const slides: Slide[] = [];
  for (const target of slideTargets) {
    const path = target.startsWith('/') ? target.slice(1) : 'ppt/' + target.replace(/^\.\.\//, '').replace(/^slides\//, 'slides/');
    const slideFile = files[path];
    if (!slideFile) continue;
    slides.push(parseSlideXml(strFromU8(slideFile)));
  }
  if (slides.length === 0) throw new Error('PPTX بلا شرائح مقروءة');
  return { title: deckTitle, slides };
}

function attr(node: unknown, name: string): string | undefined {
  const first = node as Record<string, unknown>;
  const attrs = first?.[':@'] as Record<string, string> | undefined;
  return attrs?.[`@_${name}`];
}

/** تحليل XML شريحة واحدة إلى Slide */
function parseSlideXml(xml: string): Slide {
  const nodes = parseOrdered(xml);
  let title: TextRun[] | null = null;
  const bullets: SlideBullet[] = [];

  const walk = (nodes: unknown[]): void => {
    for (const node of nodes) {
      const tag = tagOf(node);
      if (tag === 'p:sp') {
        const shapeNodes = childrenOf(node);
        // هل هو شكل عنوان؟
        let isTitle = false;
        let hasPh = false;
        for (const child of shapeNodes) {
          if (tagOf(child) === 'p:nvSpPr') {
            for (const inner of childrenOf(child)) {
              if (tagOf(inner) === 'p:nvPr') {
                for (const ph of childrenOf(inner)) {
                  if (tagOf(ph) === 'p:ph') {
                    hasPh = true;
                    const type = attr(ph, 'type');
                    if (type === 'title' || type === 'ctrTitle') isTitle = true;
                  }
                }
              }
            }
          }
        }
        // فقرات الشكل
        const paragraphs: { runs: TextRun[]; isBullet: boolean }[] = [];
        for (const child of shapeNodes) {
          if (tagOf(child) === 'p:txBody') {
            for (const txChild of childrenOf(child)) {
              if (tagOf(txChild) === 'a:p') paragraphs.push(parseAParagraph(txChild));
            }
          }
        }
        if (paragraphs.length === 0) continue;
        if (isTitle || (!hasPh && title === null)) {
          if (title === null) {
            title = paragraphs[0].runs;
            // بقية فقرات شكل العنوان تُلحق كنقاط (ملفات غريبة)
            for (let i = 1; i < paragraphs.length; i++) bullets.push({ runs: paragraphs[i].runs });
            continue;
          }
        }
        for (const para of paragraphs) bullets.push({ runs: para.runs });
      } else {
        walk(childrenOf(node));
      }
    }
  };
  walk(nodes);

  const finalTitle = title ?? [{ text: '' }];
  return { title: finalTitle, bullets };
}

/** تحليل فقرة a:p إلى مقاطع */
function parseAParagraph(node: unknown): { runs: TextRun[]; isBullet: boolean } {
  const runs: TextRun[] = [];
  let bold = false;
  let italic = false;
  let isBullet = false;
  const walk = (nodes: unknown[]): void => {
    for (const child of nodes) {
      const tag = tagOf(child);
      if (tag === 'a:rPr') {
        bold = attr(child, 'b') === '1';
        italic = attr(child, 'i') === '1';
      } else if (tag === 'a:buChar') {
        isBullet = true;
      } else if (tag === 'a:t') {
        const text = textOf(child);
        if (text !== '') runs.push({ text, ...(bold ? { bold: true } : {}), ...(italic ? { italic: true } : {}) });
      } else if (tag === 'a:br') {
        runs.push({ text: '\n' });
      } else {
        walk(childrenOf(child));
      }
    }
  };
  walk(childrenOf(node));
  return { runs, isBullet };
}
