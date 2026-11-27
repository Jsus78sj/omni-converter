/**
 * كودك EPUB (كتاب إلكتروني) عبر fflate — المرحلة 3
 * الكتابة: EPUB 3 صحيح — mimetype بلا ضغط أولاً، META-INF/container.xml،
 * OEBPS/content.opf (manifest+spine+nav)، OEBPS/content.xhtml بجسم dir آلي.
 * القراءة: container→OPF→spine→فك كل فصل XHTML عبر قارئ HTML المتسامح
 * (XHTML مغلق النهايات يعمل مع القارئ)، والعنوان من dc:title.
 */
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { XMLParser } from 'fast-xml-parser';
import type { DocumentModel } from './docModel';
import { documentDirection, documentTitle } from './docModel';
import { encodeHtml, decodeHtml } from './htmlCodec';

const EPUB_MIME = 'application/epub+zip';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** ترميز مستند إلى بايتات EPUB (فصل واحد بنفس هيكل encodeHtml الداخلي) */
export function encodeEpub(doc: DocumentModel): Uint8Array {
  const dir = documentDirection(doc);
  const lang = dir === 'rtl' ? 'ar' : 'en';
  const title = documentTitle(doc);
  // الجسم: نأخذ ما بين <body…> و</body> من encodeHtml (نفس كتل HTML الدلالية)
  const fullHtml = encodeHtml(doc);
  const bodyMatch = fullHtml.match(/<body[^>]*>([\s\S]*)<\/body>/);
  const bodyHtml = bodyMatch ? bodyMatch[1] : '';

  const contentXhtml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${lang}" lang="${lang}" dir="${dir}">\n` +
    `<head><meta charset="utf-8"/><title>${escapeXml(title)}</title>` +
    `<style>body{font-family:system-ui,sans-serif;line-height:1.7}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:6px}</style></head>\n` +
    `<body dir="${dir}">\n${bodyHtml}\n</body>\n</html>\n`;

  const uuid = 'urn:uuid:omni-' + Date.now().toString(36) + '-3';
  const opf =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${lang}">` +
    `<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">` +
    `<dc:identifier id="bookid">${escapeXml(uuid)}</dc:identifier>` +
    `<dc:title>${escapeXml(title)}</dc:title>` +
    `<dc:language>${lang}</dc:language>` +
    `<meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>` +
    `</metadata>` +
    `<manifest>` +
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>` +
    `<item id="content" href="content.xhtml" media-type="application/xhtml+xml"/>` +
    `<item id="css" href="style.css" media-type="text/css"/>` +
    `</manifest>` +
    `<spine><itemref idref="nav"/><itemref idref="content"/></spine>` +
    `</package>`;

  const navXhtml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" dir="${dir}">` +
    `<head><title>${escapeXml(title)}</title></head><body>` +
    `<nav epub:type="toc"><h1>${escapeXml(title)}</h1><ol><li><a href="content.xhtml">${escapeXml(title)}</a></li></ol></nav>` +
    `</body></html>`;

  const containerXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">` +
    `<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>` +
    `</container>`;

  const zip = zipSync(
    {
      mimetype: [strToU8(EPUB_MIME), { level: 0 }],
      'META-INF/container.xml': strToU8(containerXml),
      'OEBPS/content.opf': strToU8(opf),
      'OEBPS/nav.xhtml': strToU8(navXhtml),
      'OEBPS/content.xhtml': strToU8(contentXhtml),
      'OEBPS/style.css': strToU8('body{margin:5%}'),
    },
    { level: 6 },
  );
  return zip;
}

/** فك بايتات EPUB إلى مستند */
export function decodeEpub(bytes: Uint8Array): DocumentModel {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error('ملف EPUB غير صالح (ليس حزمة ZIP)');
  }
  const containerXml = files['META-INF/container.xml'];
  if (!containerXml) throw new Error('EPUB بلا container.xml');

  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
  const container = parser.parse(strFromU8(containerXml)) as {
    container?: { rootfiles?: { rootfile?: Record<string, string> | Record<string, string>[] } };
  };
  const rootfiles = container.container?.rootfiles?.rootfile;
  const root = Array.isArray(rootfiles) ? rootfiles[0] : rootfiles;
  const opfPath = root?.['@_full-path'];
  if (!opfPath) throw new Error('EPUB بلا ملف OPF');

  const opfFile = files[opfPath];
  if (!opfFile) throw new Error('EPUB: ملف OPF مفقود');
  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';

  const opf = parser.parse(strFromU8(opfFile)) as Record<string, Record<string, unknown>>;
  const pkg = opf['package'] ?? opf['c:package'] ?? {};

  // العنوان
  const metadata = (pkg['metadata'] ?? pkg['dc:metadata'] ?? {}) as Record<string, unknown>;
  let title: string | undefined;
  const titleValue = metadata['dc:title'];
  if (typeof titleValue === 'string') title = titleValue;
  else if (titleValue && typeof titleValue === 'object' && '#text' in (titleValue as object)) {
    title = String((titleValue as Record<string, string>)['#text']);
  }

  // قائمة manifest: id → href
  const manifest = (pkg['manifest'] ?? {}) as { item?: unknown };
  const items = Array.isArray(manifest.item) ? manifest.item : manifest.item ? [manifest.item] : [];
  const hrefs = new Set<string>();
  for (const item of items as Record<string, string>[]) {
    const href = item['@_href'];
    const media = item['@_media-type'] ?? '';
    if (href && /xhtml|html/.test(media)) hrefs.add(href);
  }
  // spine إن وجد وإلا كل ملفات manifest
  const spine = (pkg['spine'] ?? {}) as { itemref?: unknown };
  const refs = Array.isArray(spine.itemref) ? spine.itemref : spine.itemref ? [spine.itemref] : [];

  const idToHref = new Map<string, string>();
  for (const item of items as Record<string, string>[]) {
    if (item['@_id'] && item['@_href']) idToHref.set(item['@_id'], item['@_href']);
  }
  const orderedHrefs: string[] = refs
    .map((ref) => idToHref.get((ref as Record<string, string>)['@_idref'] ?? ''))
    .filter((href): href is string => Boolean(href));
  for (const href of hrefs) if (!orderedHrefs.includes(href)) orderedHrefs.push(href);

  const blocks = [];
  let mergedTitle = title;
  for (const href of orderedHrefs) {
    if (href.includes('nav.')) continue;
    const file = files[opfDir + href];
    if (!file) continue;
    const html = strFromU8(file);
    // استخراج الجسم ثم فكه
    const bodyMatch = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
    const doc = decodeHtml(bodyMatch ? bodyMatch[1] : html);
    blocks.push(...doc.blocks);
    if (!mergedTitle && doc.title) mergedTitle = doc.title;
  }
  return { title: mergedTitle, blocks };
}
