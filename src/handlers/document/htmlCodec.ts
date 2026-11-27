/**
 * كودك HTML — المرحلة 3
 * الكتابة: HTML دلالي مع dir/lang آلياً وستايل مضمن خفيف (للمعاينة والجسر العربي).
 * القراءة: قارئ متسامح بآلة حالات يتعامل مع مخرجات Word/Google Docs والمتصفحات:
 * يفهم h1-6/p/div/section/article/ul/ol/li/table/tr/td/th/blockquote/pre/code
 * و strong/b/i/em/code/a/hr — ويتجاهل head وscript وstyle والتعليقات الشرطية.
 */
import type { DocumentModel, DocBlock, TextRun } from './docModel';
import { documentDirection, runsToText, textToRuns } from './docModel';

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', mdash: '—', ndash: '–', hellip: '…',
};

/** فك كيانات HTML (أسماء شائعة + رقمية عشرية وست عشرية) */
export function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&([a-zA-Z]+);/g, (whole, name: string) => ENTITIES[name] ?? whole);
}

/** ترميز النص داخل HTML */
function encodeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** ترميز مقاطع إلى HTML داخلي */
function runsToHtml(runs: TextRun[]): string {
  return runs
    .map((r) => {
      let t = encodeText(r.text);
      if (r.code) t = `<code>${t}</code>`;
      if (r.italic) t = `<em>${t}</em>`;
      if (r.bold) t = `<strong>${t}</strong>`;
      if (r.link) t = `<a href="${encodeText(r.link)}">${t}</a>`;
      return t;
    })
    .join('');
}

const DOC_CSS = `body{font-family:system-ui,'Segoe UI',Tahoma,'Noto Naskh Arabic',sans-serif;line-height:1.7;color:#1a1a1a;max-width:46rem;margin:0 auto;padding:1rem}
h1,h2,h3,h4,h5,h6{line-height:1.35}table{border-collapse:collapse;width:100%}
td,th{border:1px solid #bbb;padding:6px 10px}code{background:#f2f2f2;border-radius:4px;padding:1px 5px}
blockquote{border-inline-start:4px solid #888;margin:0;padding-inline-start:1rem;color:#444}
pre{background:#f2f2f2;padding:0.8rem;border-radius:8px;overflow-x:auto}hr{border:none;border-top:1px solid #bbb}`;

/** ترميز مستند إلى HTML كامل (اتجاه ولغة آليان) */
export function encodeHtml(doc: DocumentModel, options: { inlineCss?: boolean } = {}): string {
  const dir = documentDirection(doc);
  const lang = dir === 'rtl' ? 'ar' : 'en';
  const title = doc.title ?? (dir === 'rtl' ? 'مستند' : 'Document');
  const parts: string[] = [];
  let listOpen: 'ul' | 'ol' | null = null;

  const closeList = () => {
    if (listOpen) { parts.push(`</${listOpen}>`); listOpen = null; }
  };

  for (const block of doc.blocks) {
    switch (block.type) {
      case 'heading':
        closeList();
        parts.push(`<h${block.level}>${runsToHtml(block.runs)}</h${block.level}>`);
        break;
      case 'paragraph':
        closeList();
        parts.push(`<p>${runsToHtml(block.runs)}</p>`);
        break;
      case 'list-item': {
        const wanted: 'ul' | 'ol' = block.ordered ? 'ol' : 'ul';
        if (listOpen !== wanted) { closeList(); parts.push(`<${wanted}>`); listOpen = wanted; }
        parts.push(`<li>${runsToHtml(block.runs)}</li>`);
        break;
      }
      case 'quote':
        closeList();
        parts.push(`<blockquote><p>${runsToHtml(block.runs)}</p></blockquote>`);
        break;
      case 'code':
        closeList();
        parts.push(`<pre><code>${encodeText(block.text)}</code></pre>`);
        break;
      case 'table': {
        closeList();
        const [first, ...rest] = block.rows;
        parts.push('<table>');
        if (block.header && first) {
          parts.push(`<thead><tr>${first.map((c) => `<th>${encodeText(c)}</th>`).join('')}</tr></thead>`);
        }
        parts.push(`<tbody>${rest.map((row) => `<tr>${row.map((c) => `<td>${encodeText(c)}</td>`).join('')}</tr>`).join('')}</tbody>`);
        parts.push('</table>');
        break;
      }
      case 'divider':
        closeList();
        parts.push('<hr>');
        break;
    }
  }
  closeList();
  const style = options.inlineCss === false ? '' : `<style>${DOC_CSS}</style>`;
  return `<!DOCTYPE html>\n<html lang="${lang}" dir="${dir}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${encodeText(title)}</title>\n${style}\n</head>\n<body dir="${dir}">\n${parts.join('\n')}\n</body>\n</html>\n`;
}

/** أنواع وسوم الكتل الافتتاحية */
const BLOCK_OPEN = /^(h[1-6]|p|div|section|article|main|header|footer|aside|ul|ol|li|table|tr|td|th|thead|tbody|blockquote|pre|hr|body)$/;
const INLINE_TAGS = new Set(['strong', 'b', 'em', 'i', 'code', 'span']);

/** فك HTML إلى مستند — متسامح مع HTML غير مغلق و Word/MHTML exports */
export function decodeHtml(html: string): DocumentModel {
  // قص الرأس والبرامج والأنماط والتعليقات (بما فيها الشرطية)
  let body = html;
  body = body.replace(/<!--[\s\S]*?-->/g, '');
  const bodyMatch = body.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  if (bodyMatch) body = bodyMatch[1];
  body = body.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
  body = body.replace(/<head[\s\S]*?<\/head>/gi, '');
  body = body.replace(/<br\s*\/?>/gi, '\n');
  body = body.replace(/<\/(p|h[1-6]|li|blockquote|div|pre|tr|hr)>/gi, '</$1>');
  // عنوان الصفحة كعنوان مستند
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1]).trim() : undefined;

  const tokens = body.split(/(<[^>]*>)/);
  const blocks: DocBlock[] = [];
  let runs: TextRun[] = [];
  let text = '';
  let bold = 0, italic = 0, code = 0;
  let linkHref: string | null = null;
  let headingLevel: number | null = null;
  let inQuote = false;
  let preMode: { buffer: string[] } | null = null;
  let table: { rows: string[][]; row: string[]; cell: string[] } | null = null;
  let listState: { ordered: boolean; index: number } | null = null;

  const flushText = () => {
    if (text === '') return;
    runs.push({ text, ...(bold > 0 ? { bold: true } : {}), ...(italic > 0 ? { italic: true } : {}), ...(code > 0 ? { code: true } : {}), ...(linkHref ? { link: linkHref } : {}) });
    text = '';
  };
  const pushRuns = () => {
    flushText();
    const filtered = runs.filter((r) => r.text !== '' && r.text.trim() !== '');
    if (filtered.length > 0) {
      if (preMode) {
        blocks.push({ type: 'code', text: (preMode.buffer.join('') + runsToText(filtered)).replace(/\n$/, '') });
        preMode = null;
      } else if (headingLevel) {
        blocks.push({ type: 'heading', level: Math.min(Math.max(headingLevel, 1), 6) as 1, runs: filtered });
        headingLevel = null;
      } else if (inQuote) {
        blocks.push({ type: 'quote', runs: filtered });
        inQuote = false;
      } else if (table) {
        table.cell.push(runsToText(filtered).trim());
      } else if (listState) {
        blocks.push({ type: 'list-item', ordered: listState.ordered, index: listState.index, runs: filtered });
      } else {
        blocks.push({ type: 'paragraph', runs: filtered });
      }
    } else if (preMode) {
      blocks.push({ type: 'code', text: preMode.buffer.join('').replace(/\n$/, '') });
      preMode = null;
    }
    runs = [];
    text = '';
    bold = 0; italic = 0; code = 0; linkHref = null;
  };

  for (const token of tokens) {
    if (token === '') continue;
    if (!token.startsWith('<')) {
      const plain = decodeEntities(token.replace(/\s+/g, ' '));
      if (preMode) preMode.buffer.push(token);
      else text += plain;
      continue;
    }
    const tagMatch = token.match(/^<\/?\s*([a-zA-Z][a-zA-Z0-9]*)/);
    if (!tagMatch) continue;
    const tag = tagMatch[1].toLowerCase();
    const isClosing = token.startsWith('</');
    const fullTag = token.match(/^<[^>]*\/?>$/)?.[0] ?? token;

    if (tag === 'pre' && !isClosing) { pushRuns(); preMode = { buffer: [] }; continue; }
    if (preMode) {
      if (isClosing && (tag === 'code' || tag === 'pre')) { pushRuns(); }
      continue;
    }

    if (!INLINE_TAGS.has(tag)) {
      // وسوم الكتل (الوسوم الداخلية إغلاقها يمر من فرع التنسيق أدناه)
      switch (tag) {
        case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6':
          pushRuns();
          if (isClosing) headingLevel = null;
          else { headingLevel = parseInt(tag.slice(1), 10); }
          continue;
        case 'p': case 'div': case 'section': case 'article': case 'main': case 'header': case 'footer': case 'aside':
          pushRuns();
          continue;
        case 'blockquote':
          pushRuns();
          if (!isClosing) inQuote = true;
          continue;
        case 'ul': case 'ol':
          pushRuns();
          listState = isClosing ? null : { ordered: tag === 'ol', index: 0 };
          continue;
        case 'li':
          if (isClosing) { pushRuns(); }
          else { pushRuns(); if (listState) listState = { ordered: listState.ordered, index: listState.index + 1 }; }
          continue;
        case 'table':
          if (isClosing) { pushRuns(); if (table && table.rows.length > 0) { blocks.push({ type: 'table', rows: table.rows, header: true }); table = null; } }
          else { pushRuns(); table = { rows: [], row: [], cell: [] }; }
          continue;
        case 'tr':
          if (table) {
            if (isClosing) {
              pushRuns();
              if (table.cell.length > 0) { table.row.push(...table.cell); table.cell = []; }
              if (table.row.length > 0) { table.rows.push(table.row); table.row = []; }
            } else {
              pushRuns();
            }
          }
          continue;
        case 'td': case 'th':
          if (table) { pushRuns(); if (isClosing && table.cell.length > 0) { table.row.push(...table.cell); table.cell = []; } }
          continue;
        case 'hr':
          pushRuns();
          blocks.push({ type: 'divider' });
          continue;
        case 'img': case 'br':
          continue;
        case 'a':
          if (isClosing) { pushRuns(); linkHref = null; }
          else {
            pushRuns();
            const href = fullTag.match(/href\s*=\s*["']([^"']*)["']/i);
            linkHref = href ? decodeEntities(href[1]) : null;
          }
          continue;
        default:
          if (BLOCK_OPEN.test(tag)) pushRuns();
          continue;
      }
    }
    // وسوم التنسيق الداخلية
    if (tag === 'strong' || tag === 'b') { flushText(); bold += isClosing ? -1 : 1; }
    else if (tag === 'em' || tag === 'i') { flushText(); italic += isClosing ? -1 : 1; }
    else if (tag === 'code') { flushText(); code += isClosing ? -1 : 1; }
    else if (tag === 'span') { flushText(); }
    else if (tag === 'a') { flushText(); }
  }
  pushRuns();
  return { title: title ?? undefined, blocks };
}

export { textToRuns };
