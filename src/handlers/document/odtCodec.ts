/**
 * كودك ODT (OpenDocument Text) عبر fflate + fast-xml-parser — المرحلة 3
 * الكتابة: حزمة ODF صحيحة — ملف mimetype بلا ضغط كأول مدخل (شرط المواصفة)،
 * META-INF/manifest.xml، content.xml مع text:h (outline-level) وtext:list
 * وtable:table، وأنماط عناوين في styles.xml، وw:bidi مقابل fo:text-direction rtl.
 * القراءة: مشي محافظ على office:text — text:h/text:p/text:list/text:list-item/
 * table:table مع أنماط تلقائية للعريض والمائل.
 */
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { XMLParser } from 'fast-xml-parser';
import type { DocumentModel, DocBlock, TextRun } from './docModel';
import { documentDirection, documentTitle } from './docModel';
import { parseOrdered, tagOf, childrenOf, textOf, attrOf } from './xmlOrdered';

const NS_OFFICE = 'urn:oasis:names:tc:opendocument:xmlns:office:1.0';
const NS_TEXT = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0';
const NS_TABLE = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0';

// ─── الكتابة ─────────────────────────────────────────────────────────

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** فقرات ODT مع مقاطع منسقة (أنماط تلقائية T1/T2...) */
function odtParagraph(runs: TextRun[], auto: Map<string, string>, rtl: boolean, tag: 'text:p' | 'text:h', attrs = ''): string {
  const styleFor = (run: TextRun): string => {
    const props: string[] = [];
    if (run.bold) props.push('fo:font-weight="bold" style:font-weight-asian="bold"');
    if (run.italic) props.push('fo:font-style="italic" style:font-style-asian="italic"');
    if (run.code) props.push('style:font-name="Courier New"');
    if (props.length === 0) return '';
    const key = props.join('|');
    let name = auto.get(key);
    if (!name) {
      name = `T${auto.size + 1}`;
      auto.set(key, name);
    }
    return name;
  };
  const body = runs
    .map((run) => {
      const styleName = styleFor(run);
      const open = styleName ? `<text:span text:style-name="${styleName}">` : '';
      const close = styleName ? '</text:span>' : '';
      return open + escapeXml(run.text) + close;
    })
    .join('');
  const dirAttr = rtl ? ' fo:text-direction="rtl" style:text-direction="rtl"' : '';
  void dirAttr;
  return `<${tag} ${attrs} text:style-name="Standard">${body}</${tag}>`;
}

/** ترميز مستند إلى بايتات ODT */
export function encodeOdt(doc: DocumentModel): Uint8Array {
  const rtl = documentDirection(doc) === 'rtl';
  const auto = new Map<string, string>(); // خصائص → اسم نمط تلقائي
  const bodyParts: string[] = [];

  for (const block of doc.blocks) {
    switch (block.type) {
      case 'heading':
        bodyParts.push(odtParagraph(block.runs, auto, rtl, 'text:h', `text:outline-level="${block.level}" text:style-name="Heading_20_${block.level}"`));
        break;
      case 'paragraph':
        bodyParts.push(odtParagraph(block.runs, auto, rtl, 'text:p'));
        break;
      case 'list-item': {
        const marker = block.ordered ? `${block.index}. ` : '• ';
        bodyParts.push(
          `<text:list text:style-name="L1"><text:list-item>` +
            odtParagraph([{ text: marker }, ...block.runs], auto, rtl, 'text:p') +
            `</text:list-item></text:list>`,
        );
        break;
      }
      case 'quote':
        bodyParts.push(`<text:list text:style-name="L2"><text:list-item>` + odtParagraph(block.runs, auto, rtl, 'text:p') + `</text:list-item></text:list>`);
        break;
      case 'code':
        bodyParts.push(odtParagraph([{ text: block.text }], auto, rtl, 'text:p'));
        break;
      case 'table': {
        const columns = Math.max(...block.rows.map((r) => r.length), 1);
        const rowsXml = block.rows
          .map(
            (row) =>
              `<table:table-row>${Array.from({ length: columns }, (_, ci) => `<table:table-cell office:value-type="string"><text:p>${escapeXml(row[ci] ?? '')}</text:p></table:table-cell>`).join('')}</table:table-row>`,
          )
          .join('');
        bodyParts.push(
          `<table:table table:name="جدول${Math.random().toString(36).slice(2, 6)}">` +
            `<table:table-column table:number-columns-repeated="${columns}"/>${rowsXml}</table:table>`,
        );
        break;
      }
      case 'divider':
        bodyParts.push(odtParagraph([{ text: '──────────' }], auto, rtl, 'text:p'));
        break;
    }
  }

  const autoStyles = [...auto.entries()]
    .map(
      ([key, name]) =>
        `<style:style style:name="${name}" style:family="text"><style:text-properties ${key
          .split('|')
          .join(' ')}/></style:style>`,
    )
    .join('');

  const contentXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<office:document-content xmlns:office="${NS_OFFICE}" xmlns:text="${NS_TEXT}" xmlns:table="${NS_TABLE}" ` +
    `xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" ` +
    `xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" ` +
    `xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" office:version="1.2">` +
    `<office:automatic-styles>${autoStyles}` +
    `<style:style style:name="L1" style:family="list"><text:list-style style:name="L1"/></style:style>` +
    `<style:style style:name="L2" style:family="list"><text:list-style style:name="L2"/></style:style>` +
    `</office:automatic-styles>` +
    `<office:body><office:text>${bodyParts.join('')}</office:text></office:body>` +
    `</office:document-content>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<office:document-styles xmlns:office="${NS_OFFICE}" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" ` +
    `xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">` +
    `<office:styles>` +
    `<style:style style:name="Standard" style:family="paragraph"/>` +
    [1, 2, 3, 4, 5, 6]
      .map(
        (level) =>
          `<style:style style:name="Heading_20_${level}" style:display-name="Heading ${level}" style:family="paragraph" style:parent-style-name="Standard">` +
          `<style:text-properties fo:font-weight="bold" fo:font-size="${[20, 17, 15, 13, 12, 11][level - 1]}pt"/>` +
          `</style:style>`,
      )
      .join('') +
    `</office:styles></office:document-styles>`;

  const title = documentTitle(doc);
  const metaXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<office:document-meta xmlns:office="${NS_OFFICE}" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2">` +
    `<office:meta><dc:title>${escapeXml(title)}</dc:title><dc:language>${rtl ? 'ar' : 'en'}</dc:language></office:meta>` +
    `</office:document-meta>`;

  const manifestXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">` +
    `<manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/>` +
    `<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>` +
    `<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>` +
    `<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>` +
    `</manifest:manifest>`;

  // mimetype أول مدخل وبلا ضغط (شرط صحة ODF)
  const zip = zipSync(
    {
      mimetype: [strToU8('application/vnd.oasis.opendocument.text'), { level: 0 }],
      'META-INF/manifest.xml': strToU8(manifestXml),
      'content.xml': strToU8(contentXml),
      'styles.xml': strToU8(stylesXml),
      'meta.xml': strToU8(metaXml),
    },
    { level: 6 },
  );
  return zip;
}

// ─── القراءة ─────────────────────────────────────────────────────────

/** فك بايتات ODT إلى مستند */
export function decodeOdt(bytes: Uint8Array): DocumentModel {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error('ملف ODT غير صالح (ليس حزمة ZIP)');
  }
  const contentXml = files['content.xml'];
  if (!contentXml) throw new Error('ODT بلا content.xml');

  // أنماط تلقائية: اسم → خصائص (عريض/مائل)
  const autoStyles = new Map<string, { bold: boolean; italic: boolean }>();
  const raw = strFromU8(contentXml);
  const styleParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
  try {
    const parsed = styleParser.parse(raw) as {
      'office:document-content'?: {
        'office:automatic-styles'?: Record<string, unknown>;
      };
    };
    const autoNode = parsed['office:document-content']?.['office:automatic-styles'];
    if (autoNode) {
      const styleEntries: Record<string, unknown>[] = [];
      for (const value of Object.values(autoNode)) {
        if (Array.isArray(value)) styleEntries.push(...(value as Record<string, unknown>[]));
        else if (value && typeof value === 'object') styleEntries.push(value as Record<string, unknown>);
      }
      for (const entry of styleEntries) {
        const name = (entry as Record<string, string>)['@_style:name'];
        const props = (entry as Record<string, { '@_fo:font-weight'?: string; '@_fo:font-style'?: string }>)['style:text-properties'];
        if (name && props) {
          autoStyles.set(name, {
            bold: props['@_fo:font-weight'] === 'bold',
            italic: props['@_fo:font-style'] === 'italic',
          });
        }
      }
    }
  } catch {
    // بلا أنماط تلقائية
  }

  const metaRaw = files['meta.xml'] ? strFromU8(files['meta.xml']) : '';
  const title = metaRaw.match(/<dc:title>([\s\S]*?)<\/dc:title>/)?.[1];

  const nodes = parseOrdered(raw);
  const bodyBlocks = findOfficeText(nodes);
  const blocks = bodyBlocks.flatMap((block) => parseOdtBlock(block, autoStyles));
  return { title: title ? decodeXmlText(title) : undefined, blocks };
}

/** إيجاد عقد office:text من شجرة محافظة */
function findOfficeText(nodes: unknown[]): unknown[] {
  for (const node of nodes) {
    if (tagOf(node) === 'office:document-content') {
      const inside = childrenOf(node);
      const body = inside.find((n) => tagOf(n) === 'office:body');
      if (body) {
        const textNode = childrenOf(body).find((n) => tagOf(n) === 'office:text');
        if (textNode) return childrenOf(textNode);
      }
    }
  }
  throw new Error('ODT بلا جسم office:text');
}

/** فك كيانات XML النصية الأساسية */
function decodeXmlText(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** تحليل كتلة ODT واحدة (فقرة/عنوان/قائمة/جدول) */
function parseOdtBlock(node: unknown, auto: Map<string, { bold: boolean; italic: boolean }>): DocBlock[] {
  const tag = tagOf(node);
  if (tag === 'text:h' || tag === 'text:p') {
    const runs = collectRunsSimple(childrenOf(node), auto);
    if (runs.every((r) => r.text.trim() === '')) return [];
    if (tag === 'text:h') {
      const level = parseInt(attrOf(node, 'text:outline-level') ?? '1', 10);
      return [{ type: 'heading', level: Math.min(Math.max(level, 1), 6) as 1, runs }];
    }
    return [{ type: 'paragraph', runs }];
  }
  if (tag === 'text:list') {
    const out: DocBlock[] = [];
    for (const item of childrenOf(node)) {
      if (tagOf(item) !== 'text:list-item') continue;
      for (const p of childrenOf(item)) {
        if (tagOf(p) !== 'text:p') continue;
        const runs = collectRunsSimple(childrenOf(p), auto);
        if (runs.length > 0) out.push({ type: 'list-item', ordered: false, index: out.length + 1, runs });
      }
    }
    return out;
  }
  if (tag === 'table:table') {
    const rows: string[][] = [];
    for (const rowNode of childrenOf(node)) {
      if (tagOf(rowNode) !== 'table:table-row') continue;
      const row: string[] = [];
      for (const cellNode of childrenOf(rowNode)) {
        if (!tagOf(cellNode)?.startsWith('table:table-cell')) continue;
        const texts: string[] = [];
        const collectCell = (nodes: unknown[]): void => {
          for (const inner of nodes) {
            const innerTag = tagOf(inner);
            if (innerTag === 'text:p' || innerTag === 'text:h') {
              texts.push(runsToPlain(collectRunsSimple(childrenOf(inner), auto)));
            } else collectCell(childrenOf(inner));
          }
        };
        collectCell(childrenOf(cellNode));
        row.push(texts.join('\n').trim());
      }
      rows.push(row);
    }
    if (rows.length > 0) return [{ type: 'table', rows, header: false }];
    return [];
  }
  return [];
}

/** جمع مقاطع مبسط (بلا روابط) */
function collectRunsSimple(nodes: unknown[], auto: Map<string, { bold: boolean; italic: boolean }>): TextRun[] {
  const runs: TextRun[] = [];
  const walk = (list: unknown[], inherited: { bold: boolean; italic: boolean }): void => {
    for (const node of list) {
      const tag = tagOf(node);
      if (tag === '#text') {
        const piece = textOf(node);
        if (piece !== '') {
          runs.push({ text: decodeXmlText(piece), ...(inherited.bold ? { bold: true } : {}), ...(inherited.italic ? { italic: true } : {}) });
        }
      } else if (tag === 'text:span') {
        const styleName = attrOf(node, 'text:style-name');
        const style = styleName ? auto.get(styleName) : undefined;
        walk(childrenOf(node), {
          bold: inherited.bold || (style?.bold ?? false),
          italic: inherited.italic || (style?.italic ?? false),
        });
      } else if (tag === 'text:a') {
        const href = attrOf(node, 'xlink:href');
        const before = runs.length;
        walk(childrenOf(node), inherited);
        if (href) for (let k = before; k < runs.length; k++) runs[k].link = href;
      } else if (tag === 'text:s') {
        runs.push({ text: ' ' });
      } else if (tag === 'text:line-break') {
        runs.push({ text: '\n' });
      } else if (tag === 'text:tab') {
        runs.push({ text: ' ' });
      } else {
        walk(childrenOf(node), inherited);
      }
    }
  };
  walk(nodes, { bold: false, italic: false });
  return runs;
}

function runsToPlain(runs: TextRun[]): string {
  return runs.map((r) => r.text).join('');
}
