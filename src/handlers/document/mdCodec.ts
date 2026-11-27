/**
 * كودك ماركداون MD — المرحلة 3
 * الكتابة: عناوين #، قوائم - / 1.، جداول GFM، تنسيق ** * `، روابط، شيفرة ```.
 * القراءة: آلة حالات سطرية (سياج شيفرة، عناوين، جداول، قوائم، اقتباس) +
 * مفكك تنسيق داخلي. يدعم المخرجات الشائعة بلا محرك CommonMark كامل.
 */
import type { DocumentModel, DocBlock, TextRun } from './docModel';
import { textToRuns } from './docModel';

/** ترميز مقاطع إلى ماركداون داخلي */
function runsToMd(runs: TextRun[]): string {
  return runs
    .map((r) => {
      let text = r.text;
      if (r.code) return `\`${text}\``;
      if (r.link) return `[${text}](${r.link})`;
      if (r.bold && r.italic) text = `***${text}***`;
      else if (r.bold) text = `**${text}**`;
      else if (r.italic) text = `*${text}*`;
      return text;
    })
    .join('');
}

/** ترميز مستند إلى ماركداون */
export function encodeMd(doc: DocumentModel): string {
  const out: string[] = [];
  // العنوان العام (doc.title) لا يُكتب في MD — أول h1 كتلة يمثله طبيعياً
  let inList = false;
  for (const block of doc.blocks) {
    switch (block.type) {
      case 'heading':
        if (inList) { out.push(''); inList = false; }
        out.push(`${'#'.repeat(block.level)} ${runsToMd(block.runs)}`, '');
        break;
      case 'paragraph':
        if (inList) { out.push(''); inList = false; }
        out.push(runsToMd(block.runs), '');
        break;
      case 'list-item':
        out.push(block.ordered ? `${block.index}. ${runsToMd(block.runs)}` : `- ${runsToMd(block.runs)}`);
        inList = true;
        break;
      case 'quote':
        if (inList) { out.push(''); inList = false; }
        out.push(`> ${runsToMd(block.runs)}`, '');
        break;
      case 'code':
        out.push('```', block.text, '```', '');
        break;
      case 'table': {
        const rows = block.rows;
        if (rows.length === 0) break;
        out.push(`| ${rows[0].join(' | ')} |`);
        out.push(`| ${rows[0].map(() => '---').join(' | ')} |`);
        for (const row of rows.slice(1)) out.push(`| ${row.join(' | ')} |`);
        out.push('');
        inList = false;
        break;
      }
      case 'divider':
        out.push('---', '');
        break;
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
}

/** فك ماركداون داخلي إلى مقاطع (تنسيق + روابط) */
function parseInline(text: string): TextRun[] {
  const runs: TextRun[] = [];
  let rest = text;
  const pattern = /(\*\*\*|\*\*|\*|`|\[)/;
  let buffer = '';
  const flush = () => {
    if (buffer !== '') { runs.push({ text: buffer }); buffer = ''; }
  };
  while (rest !== '') {
    const match = rest.match(pattern);
    if (!match || match.index === undefined) { buffer += rest; break; }
    buffer += rest.slice(0, match.index);
    rest = rest.slice(match.index + match[0].length);
    const marker = match[0];
    if (marker === '`') {
      const end = rest.indexOf('`');
      if (end === -1) { buffer += '`'; continue; }
      flush();
      runs.push({ text: rest.slice(0, end), code: true });
      rest = rest.slice(end + 1);
    } else if (marker === '[') {
      const end = rest.indexOf('](');
      const close = end === -1 ? -1 : rest.indexOf(')', end + 2);
      if (end === -1 || close === -1) { buffer += '['; continue; }
      flush();
      runs.push({ text: rest.slice(0, end), link: rest.slice(end + 2, close) });
      rest = rest.slice(close + 1);
    } else {
      // bold-italic/bold/italic: ابحث عن نهاية أقرب إغلاق مطابق
      const closer = marker === '***' ? '***' : marker;
      const end = rest.indexOf(closer);
      if (end === -1) { buffer += marker; continue; }
      flush();
      runs.push({
        text: rest.slice(0, end),
        bold: marker !== '*',
        italic: marker !== '**',
      });
      rest = rest.slice(end + closer.length);
    }
  }
  flush();
  return runs.length === 0 ? textToRuns(text) : runs;
}

/** فك نص ماركداون إلى مستند */
export function decodeMd(text: string): DocumentModel {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = clean.replace(/\r\n?/g, '\n').split('\n');
  const blocks: DocBlock[] = [];
  let para: string[] = [];
  let codeFence: string[] | null = null;
  let tableRows: string[][] | null = null;
  let tableHeader = false;

  const flushPara = () => {
    if (para.length > 0) {
      blocks.push({ type: 'paragraph', runs: parseInline(para.join(' ')) });
      para = [];
    }
  };
  const flushTable = () => {
    if (tableRows && tableRows.length > 0) {
      blocks.push({ type: 'table', rows: tableRows, header: tableHeader });
    }
    tableRows = null;
    tableHeader = false;
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (codeFence !== null) {
      if (/^```/.test(line.trim())) { blocks.push({ type: 'code', text: codeFence.join('\n') }); codeFence = null; }
      else codeFence.push(line);
      continue;
    }
    const fence = line.trim().match(/^```(\S*)\s*$/);
    if (fence) { flushPara(); flushTable(); codeFence = []; continue; }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      flushPara(); flushTable();
      blocks.push({ type: 'heading', level: heading[1].length as 1, runs: parseInline(heading[2].replace(/\s+#+\s*$/, '')) });
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { flushPara(); flushTable(); blocks.push({ type: 'divider' }); continue; }

    const listMatch = line.match(/^\s*(?:[-*+]|\d{1,3}[.)])\s+(.*)$/);
    if (listMatch) {
      flushPara(); flushTable();
      const ordered = /^\s*\d/.test(line);
      const prev = blocks[blocks.length - 1];
      const index = prev && prev.type === 'list-item' && prev.ordered === ordered ? prev.index + 1 : 1;
      blocks.push({ type: 'list-item', ordered, index, runs: parseInline(listMatch[1]) });
      continue;
    }
    const quoteMatch = line.match(/^\s*>\s?(.*)$/);
    if (quoteMatch) { flushPara(); flushTable(); blocks.push({ type: 'quote', runs: parseInline(quoteMatch[1]) }); continue; }

    if (/^\s*\|.*\|\s*$/.test(line)) {
      flushPara();
      const cells = line.trim().slice(1, -1).split('|').map((c) => c.trim());
      // صف الفصل |---|: يميّز الصفوف السابقة كترويسة (لا يُدفع)
      if (cells.every((c) => /^:?-{3,}:?$/.test(c))) {
        if (tableRows && tableRows.length > 0) tableHeader = true;
        continue;
      }
      if (tableRows === null) tableRows = [];
      tableRows.push(cells);
      continue;
    }
    flushTable();
    if (line.trim() === '') { flushPara(); continue; }
    para.push(line.trim());
  }
  if (codeFence !== null) blocks.push({ type: 'code', text: codeFence.join('\n') });
  flushTable();
  flushPara();
  return { blocks };
}
