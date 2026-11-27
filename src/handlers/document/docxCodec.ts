/**
 * كودك DOCX عبر fflate + fast-xml-parser (preserveOrder) — المرحلة 3
 * الكتابة: حزمة OOXML صحيحة — [Content_Types].xml، _rels/.rels، word/styles.xml
 * (Heading1-6 حقيقية)، word/document.xml مع w:bidi للعربية و w:tbl للجداول وروابط.
 * القراءة: walk محافظ للترتيب — فقرات بعناوين من pStyle، مقاطع b/i/rtl،
 * جداول، فواصل أسطر w:br، روابط عبر word/_rels/document.xml.rels.
 */
import { zipSync, strToU8, unzipSync, strFromU8 } from 'fflate';
import type { DocumentModel, DocBlock, TextRun } from './docModel';
import { documentDirection, documentTitle, textToRuns } from './docModel';
import { XMLParser } from 'fast-xml-parser';
import { parseOrdered, tagOf, childrenOf, textOf, attrOf } from './xmlOrdered';

// ─── الكتابة ─────────────────────────────────────────────────────────

const HEADING_SIZE_HP: Record<number, number> = { 1: 56, 2: 44, 3: 32, 4: 28, 5: 26, 6: 24 };

/** XML للفقرة: أسلوب فقرة + خصائص RTL (والروابط عبر خريطة rels) */
function docxParagraph(
  runs: TextRun[],
  opts: { style?: string; size?: number; rtl: boolean; mono?: boolean; indent?: boolean; links?: Map<string, string> },
): string {
  const pPr =
    `<w:pPr>${opts.style ? `<w:pStyle w:val="${opts.style}"/>` : ''}` +
    `${opts.rtl ? '<w:bidi/>' : ''}` +
    `${opts.indent ? '<w:ind w:left="567"/>' : ''}` +
    `</w:pPr>`;
  const body = runs
    .map((run) => {
      const rPr =
        '<w:rPr>' +
        (run.bold ? '<w:b/><w:bCs/>' : '') +
        (run.italic ? '<w:i/><w:iCs/>' : '') +
        (opts.rtl ? '<w:rtl/>' : '') +
        (run.code || opts.mono ? '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/>' : '') +
        `<w:sz w:val="${opts.size ?? 22}"/><w:szCs w:val="${opts.size ?? 22}"/>` +
        '</w:rPr>';
      const runXml = `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(run.text)}</w:t></w:r>`;
      if (run.link && opts.links) {
        let id = opts.links.get(run.link);
        if (!id) {
          id = `rIdL${opts.links.size + 1}`;
          opts.links.set(run.link, id);
        }
        return `<w:hyperlink r:id="${id}" w:history="1">${runXml}</w:hyperlink>`;
      }
      return runXml;
    })
    .join('');
  return `<w:p>${pPr}${body}</w:p>`;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** ترميز مستند إلى بايتات DOCX */
export function encodeDocx(doc: DocumentModel): Uint8Array {
  const rtl = documentDirection(doc) === 'rtl';
  const styleNames = ['Heading1', 'Heading2', 'Heading3', 'Heading4', 'Heading5', 'Heading6'];
  const links = new Map<string, string>(); // الرابط → معرف علاقة

  // أنماط العناوين
  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    styleNames
      .map((name, i) => {
        const level = i + 1;
        const size = HEADING_SIZE_HP[level];
        return (
          `<w:style w:type="paragraph" w:styleId="${name}">` +
          `<w:name w:val="heading ${level}"/><w:basedOn w:val="Normal"/>` +
          `<w:pPr><w:keepNext/><w:outlineLvl w:val="${i}"/>${rtl ? '<w:bidi/>' : ''}</w:pPr>` +
          `<w:rPr><w:b/><w:bCs/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${rtl ? '<w:rtl/>' : ''}</w:rPr>` +
          `</w:style>`
        );
      })
      .join('') +
    `</w:styles>`;

  const bodyParts: string[] = [];
  for (const block of doc.blocks) {
    switch (block.type) {
      case 'heading':
        bodyParts.push(docxParagraph(block.runs, { style: `Heading${block.level}`, size: HEADING_SIZE_HP[block.level], rtl, links }));
        break;
      case 'paragraph':
        bodyParts.push(docxParagraph(block.runs, { rtl, links }));
        break;
      case 'list-item':
        bodyParts.push(
          docxParagraph(
            [{ text: block.ordered ? `${block.index}. ` : '• ' }, ...block.runs],
            { rtl, indent: true, links },
          ),
        );
        break;
      case 'quote':
        bodyParts.push(docxParagraph(block.runs, { rtl, indent: true, links }));
        break;
      case 'code':
        bodyParts.push(docxParagraph(textToRuns(block.text), { rtl, mono: true, size: 20 }));
        break;
      case 'table': {
        const columns = Math.max(...block.rows.map((r) => r.length), 1);
        const width = Math.floor(9288 / columns);
        const rowsXml = block.rows
          .map((row, _ri) => {
            const cells: string[] = [];
            for (let ci = 0; ci < columns; ci++) {
              const text = row[ci] ?? '';
              cells.push(
                `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr>` +
                  docxParagraph(textToRuns(text), { rtl }) +
                `</w:tc>`,
              );
            }
            return `<w:tr>${cells.join('')}</w:tr>`;
          })
          .join('');
        bodyParts.push(
          `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>` +
            `<w:tblBorders><w:top w:val="single" w:sz="4" w:color="999999"/><w:left w:val="single" w:sz="4" w:color="999999"/>` +
            `<w:bottom w:val="single" w:sz="4" w:color="999999"/><w:right w:val="single" w:sz="4" w:color="999999"/>` +
            `<w:insideH w:val="single" w:sz="4" w:color="999999"/><w:insideV w:val="single" w:sz="4" w:color="999999"/>` +
            `</w:tblBorders></w:tblPr>${rowsXml}</w:tbl>`,
        );
        break;
      }
      case 'divider':
        bodyParts.push(docxParagraph(textToRuns('──────────'), { rtl }));
        break;
    }
  }

  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:document ` +
    `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<w:body>${bodyParts.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>` +
    `<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>` +
    `</w:body></w:document>`;

  const title = documentTitle(doc);
  const coreXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
    `xmlns:dc="http://purl.org/dc/elements/1.1/">` +
    `<dc:title>${escapeXml(title)}</dc:title><dc:language>${rtl ? 'ar' : 'en'}</dc:language>` +
    `</cp:coreProperties>`;

  const zip = zipSync(
    {
      '[Content_Types].xml': strToU8(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
          `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
          `<Default Extension="xml" ContentType="application/xml"/>` +
          `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
          `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
          `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
          `</Types>`,
      ),
      '_rels/.rels': strToU8(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
          `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
          `</Relationships>`,
      ),
      'word/_rels/document.xml.rels': strToU8(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
          [...links.entries()]
            .map(
              ([url, id]) =>
                `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(url)}" TargetMode="External"/>`,
            )
            .join('') +
          `</Relationships>`,
      ),
      'word/document.xml': strToU8(documentXml),
      'word/styles.xml': strToU8(stylesXml),
      'docProps/core.xml': strToU8(coreXml),
    },
    { level: 6 },
  );
  return zip;
}

// ─── القراءة ─────────────────────────────────────────────────────────

/** فك بايتات DOCX إلى مستند */
export function decodeDocx(bytes: Uint8Array): DocumentModel {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error('ملف DOCX غير صالح (ليس حزمة ZIP)');
  }
  const docXml = files['word/document.xml'];
  if (!docXml) throw new Error('DOCX بلا وثيقة document.xml');

  // روابط العلاقات (اختياري)
  const rels = new Map<string, string>();
  const relsFile = files['word/_rels/document.xml.rels'];
  if (relsFile) {
    try {
      const parsed = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' }).parse(
        strFromU8(relsFile),
      ) as { Relationships?: { Relationship?: Record<string, string> | Record<string, string>[] } };
      const relList = parsed.Relationships?.Relationship;
      for (const rel of Array.isArray(relList) ? relList : relList ? [relList] : []) {
        rels.set(rel['@_Id'], rel['@_Target']);
      }
    } catch {
      // بلا روابط
    }
  }

  const nodes = parseOrdered(strFromU8(docXml));
  const blocks: DocBlock[] = walkBody(nodes, rels);
  return { blocks };
}

/** مشي على أبناء w:body */
function walkBody(nodes: unknown[], rels: Map<string, string>): DocBlock[] {
  const blocks: DocBlock[] = [];
  for (const node of nodes) {
    const tag = tagOf(node);
    if (tag === 'w:p') {
      const block = parseParagraph(node, rels);
      if (block) blocks.push(block);
    } else if (tag === 'w:tbl') {
      const table = parseTable(node);
      if (table) blocks.push(table);
    } else if (tag) {
      // أغلفة البنية: w:document/w:body وغيرها
      blocks.push(...walkBody(childrenOf(node), rels));
    }
  }
  return blocks;
}

/** تحليل فقرة w:p إلى كتلة (عنوان/فقرة/قائمة) */
function parseParagraph(node: unknown, rels: Map<string, string>): DocBlock | null {
  const runs: TextRun[] = [];
  let style: string | undefined;
  let hasNumPr = false;

  const walk = (nodes: unknown[], runFmt: { bold: boolean; italic: boolean; mono: boolean }) => {
    for (const child of nodes) {
      const tag = tagOf(child);
      const kids = childrenOf(child);
      switch (tag) {
        case 'w:pPr': {
          for (const pChild of kids) {
            const pTag = tagOf(pChild);
            if (pTag === 'w:pStyle') style = attrOf(pChild, 'w:val');
            if (pTag === 'w:numPr') hasNumPr = true;
          }
          break;
        }
        case 'w:r': {
          let rBold = runFmt.bold;
          let rItalic = runFmt.italic;
          let rMono = runFmt.mono;
          const runKids = kids;
          for (const rChild of runKids) {
            const rTag = tagOf(rChild);
            if (rTag === 'w:rPr') {
              for (const prop of childrenOf(rChild)) {
                const propTag = tagOf(prop);
                if (propTag === 'w:b' || propTag === 'w:bCs') {
                  const val = attrOf(prop, 'w:val');
                  rBold = val !== '0' && val !== 'false';
                } else if (propTag === 'w:i' || propTag === 'w:iCs') {
                  const val = attrOf(prop, 'w:val');
                  rItalic = val !== '0' && val !== 'false';
                } else if (propTag === 'w:rFonts') {
                  const ascii = attrOf(prop, 'w:ascii') ?? '';
                  if (/courier|consol|mono/i.test(ascii)) rMono = true;
                }
              }
            } else if (rTag === 'w:t') {
              const piece = textOf(rChild);
              if (piece !== '') {
                runs.push({ text: piece, ...(rBold ? { bold: true } : {}), ...(rItalic ? { italic: true } : {}), ...(rMono ? { code: true } : {}) });
              }
            } else if (rTag === 'w:br' || rTag === 'w:cr') {
              runs.push({ text: '\n' });
            } else if (rTag === 'w:tab') {
              runs.push({ text: ' ' });
            }
          }
          break;
        }
        case 'w:hyperlink': {
          const relId = attrOf(child, 'r:id');
          const href = relId ? rels.get(relId) : undefined;
          const start = runs.length;
          walk(kids, runFmt);
          // الرابط يخص مقاطع هذا العنصر فقط
          if (href) for (let k = start; k < runs.length; k++) runs[k].link = href;
          break;
        }
        case 'w:bookmarkStart': case 'w:proofErr': case 'w:bookmarkEnd':
          break;
        default:
          walk(kids, runFmt);
      }
    }
  };
  walk(childrenOf(node), { bold: false, italic: false, mono: false });

  const hasText = runs.some((r) => r.text.trim() !== '');
  if (!hasText) return null;

  const styleMatch = style?.match(/^Heading(\d)$/i) ?? style?.match(/^T[oú]tulo(\d)/i);
  if (styleMatch) {
    return { type: 'heading', level: Math.min(parseInt(styleMatch[1], 10), 6) as 1, runs };
  }
  const firstText = runs[0]?.text ?? '';
  const bullet = firstText.match(/^(•|·|-|\*)\s+(.*)$/);
  if (bullet && runs.length >= 1) {
    return { type: 'list-item', ordered: false, index: 1, runs: [{ ...runs[0], text: bullet[2] }, ...runs.slice(1)] };
  }
  const ordered = firstText.match(/^(\d{1,3})[.)]\s+(.*)$/);
  if (ordered) {
    return { type: 'list-item', ordered: true, index: parseInt(ordered[1], 10), runs: [{ ...runs[0], text: ordered[2] }, ...runs.slice(1)] };
  }
  if (hasNumPr) return { type: 'list-item', ordered: false, index: 1, runs };
  return { type: 'paragraph', runs };
}

/** تحليل w:tbl إلى كتلة جدول */
function parseTable(node: unknown): DocBlock | null {
  const rows: string[][] = [];
  for (const child of childrenOf(node)) {
    if (tagOf(child) !== 'w:tr') continue;
    const row: string[] = [];
    for (const tc of childrenOf(child)) {
      if (tagOf(tc) !== 'w:tc') continue;
      const cellRuns: string[] = [];
      const collect = (nodes: unknown[]): void => {
        for (const inner of nodes) {
          const innerTag = tagOf(inner);
          if (innerTag === 'w:t') cellRuns.push(textOf(inner));
          else collect(childrenOf(inner));
        }
      };
      collect(childrenOf(tc));
      row.push(cellRuns.join('').trim());
    }
    rows.push(row);
  }
  if (rows.length === 0) return null;
  return { type: 'table', rows, header: false };
}

export { textToRuns };
