/**
 * كودك RTF — المرحلة 3 (الأصعب بنيةً بعد DOCX)
 * الكتابة: {\rtf1} مع \uN لكل حرف غير ASCII (يعمل في كل القارئات)،
 * عناوين بـ \outlinelevelN+\b+\fs، RTL بـ \rtlpar، جداول \cellx/\cell/\row.
 * القراءة: آلة حالات رمزية — مجموعات {}، \uN (بسلبية 16-bit)، \'hh بترميز
 * windows-1256 عبر TextDecoder المضمّن، تخطي الوجهات {\*\...} و{\pntext...}،
 * جداول متجاورة تُجمع في جدول واحد، تنسيق \b/\i بحدود المجموعات.
 */
import type { DocumentModel, DocBlock, TextRun } from './docModel';

/** تهريب نص إلى RTF: رموز خاصة + \uN لغير ASCII (موقّع 16-bit) */
function rtfEscape(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (ch === '\\' || ch === '{' || ch === '}') out += '\\' + ch;
    else if (code < 128) out += ch;
    else if (code <= 32767) out += `\\u${code}?`;
    else out += `\\u${code - 65536}?`;
  }
  return out;
}

const HEADING_SIZE: Record<number, number> = { 1: 40, 2: 34, 3: 28, 4: 26, 5: 24, 6: 22 };

/** ترميز مستند إلى RTF (اتجاه عربي آلي) */
export function encodeRtf(doc: DocumentModel, rtl = true): string {
  const parts: string[] = [
    '{\\rtf1\\ansi\\ansicpg1256\\deff0',
    '{\\fonttbl{\\f0\\fswiss\\fcharset0 Arial;}{\\f1\\fmodern\\fcharset0 Courier New;}}',
    '\\paperw11906\\paperh16838\\margl1134\\margr1134\\margt1134\\margb1134',
    rtl ? '\\rtlpar' : '',
  ];
  const rtlPrefix = rtl ? '\\rtlpar' : '';
  const emitRuns = (runs: TextRun[], fontSize: number, mono = false): string => {
    let out = '';
    for (const run of runs) {
      const open =
        (run.bold ? '\\b ' : '') +
        (run.italic ? '\\i ' : '') +
        (mono ? '\\f1\\fs20 ' : `\\fs${fontSize} `);
      const close =
        (run.italic ? '\\i0 ' : '') + (run.bold ? '\\b0 ' : '') + (mono ? '\\f0\\fs22 ' : '');
      if (run.link) {
        out += `{\\field{\\*\\fldinst{HYPERLINK "${rtfEscape(run.link)}"}}{\\fldrslt ${open}${rtfEscape(run.text)}${close}}}`;
      } else {
        out += open + rtfEscape(run.text) + close;
      }
    }
    return out;
  };

  for (const block of doc.blocks) {
    switch (block.type) {
      case 'heading': {
        const size = HEADING_SIZE[block.level] ?? 22;
        parts.push(`\\pard${rtlPrefix}\\outlinelevel${block.level - 1}\\sa100\\sb100 ${emitRuns(block.runs, size)}\\fs22\\par`);
        break;
      }
      case 'paragraph':
        parts.push(`\\pard${rtlPrefix}\\fs22 ${emitRuns(block.runs, 22)}\\par`);
        break;
      case 'list-item':
        parts.push(
          `\\pard${rtlPrefix}\\fs22 ${block.ordered ? rtfEscape(`${block.index}. `) : rtfEscape('• ')}${emitRuns(block.runs, 22)}\\par`,
        );
        break;
      case 'quote':
        parts.push(`\\pard${rtlPrefix}\\li567\\ri567\\sa100\\fs22 ${emitRuns(block.runs, 22)}\\par`);
        break;
      case 'code':
        parts.push(`\\pard${rtlPrefix}\\sa100 ${emitRuns([{ text: block.text }], 20, true)}\\par`);
        break;
      case 'table': {
        const width = 2200;
        for (const row of block.rows) {
          const cells = row
            .map((cell, i) => `\\cellx${width * (i + 1)} \\intbl\\fs22 ${rtfEscape(cell)}\\cell`)
            .join(' ');
          parts.push(`\\trowd\\trgaph108 ${cells}\\row`);
        }
        parts.push('\\pard\\par');
        break;
      }
      case 'divider':
        parts.push(`\\pard\\fs22 ${rtfEscape('—'.repeat(20))}\\par`);
        break;
    }
  }
  parts.push('}');
  return parts.join('\n') + '\n';
}

/** حالة تنسيق جارية (تُحفظ وتُستعاد مع المجموعات) */
interface RtfState {
  bold: boolean;
  italic: boolean;
  mono: boolean;
  heading: number | null;
}

const INITIAL_STATE: RtfState = { bold: false, italic: false, mono: false, heading: null };

/** فك RTF إلى مستند — قراءة متسامحة مع مخرجات Word/LibreOffice */
export function decodeRtf(rtf: string): DocumentModel {
  const blocks: DocBlock[] = [];
  const groups: RtfState[] = [];
  const state: RtfState = { ...INITIAL_STATE };
  const runStack: TextRun[] = [];
  let text = '';
  let pendingHex: number[] = [];
  let codepage = 1256;
  let skipFallbackAfterUnicode = false;
  const tableRows: string[][] = [];
  let tableRow: string[] = [];

  /** دفع البايتات السداسية المتتالية كترميز واحد (cp1256) */
  function flushHex(): void {
    if (pendingHex.length === 0) return;
    text += new TextDecoder(`windows-${codepage}`, { fatal: false }).decode(new Uint8Array(pendingHex));
    pendingHex = [];
  }

  function flushRun(): void {
    flushHex();
    if (text === '') return;
    runStack.push({
      text,
      ...(state.bold ? { bold: true } : {}),
      ...(state.italic ? { italic: true } : {}),
      ...(state.mono ? { code: true } : {}),
    });
    text = '';
  }

  function runsToPlain(runs: TextRun[]): string {
    return runs.map((r) => r.text).join('').trim();
  }

  /** إفراغ جدول معلّق قبل أول كتلة غير جدولية */
  function flushPendingTable(): void {
    if (tableRows.length > 0) {
      // نسخة مستقلة: tableRows تُفرَّغ بعد الدفع (تجنب الاسم المستعار)
      blocks.push({ type: 'table', rows: tableRows.map((r) => [...r]), header: tableRows.length > 1 });
      tableRows.length = 0;
    }
  }

  function flushParagraph(kind: 'para' | 'quote' | 'list'): void {
    flushRun();
    flushPendingTable();
    const runs = runStack.filter((r) => r.text.trim() !== '');
    runStack.length = 0;
    if (runs.length === 0) return;
    const first = runs[0];
    if (kind !== 'quote' && !state.heading) {
      // قوائم مكتوبة كنص ("• " أو "1. ")
      const bullet = first.text.match(/^(•|·|-)\s+(.*)$/);
      const ordered = first.text.match(/^(\d{1,3})[.)]\s+(.*)$/);
      if (bullet) {
        blocks.push({ type: 'list-item', ordered: false, index: 1, runs: [{ ...first, text: bullet[2] }, ...runs.slice(1)] });
        return;
      }
      if (ordered) {
        blocks.push({ type: 'list-item', ordered: true, index: parseInt(ordered[1], 10), runs: [{ ...first, text: ordered[2] }, ...runs.slice(1)] });
        return;
      }
    }
    if (state.heading) {
      blocks.push({ type: 'heading', level: Math.min(state.heading, 6) as 1, runs });
    } else if (kind === 'quote') {
      blocks.push({ type: 'quote', runs });
    } else {
      blocks.push({ type: 'paragraph', runs });
    }
  }

  function flushCell(): void {
    flushRun();
    tableRow.push(runsToPlain(runStack));
    runStack.length = 0;
  }

  function flushRow(): void {
    flushRun();
    if (tableRow.length > 0) {
      tableRows.push(tableRow);
      tableRow = [];
    }
  }

  const src = rtf;
  const n = src.length;
  let i = 0;
  while (i < n) {
    const ch = src[i];
    if (ch === '{') {
      flushRun();
      groups.push({ ...state });
      // وجهة لا تُقرأ: {\*\...}، {\pntext...}، {\fonttbl}، {\stylesheet}...
      const rest = src.slice(i + 1, i + 80);
      if (
        /^\\\*/.test(rest) ||
        /^\\(fonttbl|colortbl|stylesheet|info|generator|pict|objdata|themedata|datastore|listtable|listoverridetable|latentstyles|pn|footer|header)\b/.test(rest) ||
        /^\\pntext\b/.test(rest)
      ) {
        let depth = 0;
        while (i < n) {
          if (src[i] === '\\') { i += 2; continue; }
          if (src[i] === '{') depth++;
          else if (src[i] === '}') { depth--; if (depth === 0) { i++; break; } }
          i++;
        }
        continue;
      }
      i++;
      continue;
    }
    if (ch === '}') {
      flushRun();
      Object.assign(state, groups.pop() ?? INITIAL_STATE);
      i++;
      continue;
    }
    if (ch === '\\') {
      const m = src.slice(i + 1).match(/^'([0-9a-fA-F]{2})|^\\([{}\\~*-])|^([a-zA-Z]+)(-?\d+)?\s?/);
      if (!m) { i++; continue; }
      if (m[1] !== undefined) {
        // \'hh — بايت سداسي عشري (بديل غير اليونيكود)
        if (!skipFallbackAfterUnicode) pendingHex.push(parseInt(m[1], 16));
        else skipFallbackAfterUnicode = false;
        i += 4;
        continue;
      }
      if (m[2] !== undefined) {
        // رموز مهرَّبة: \{ \} \\ و \~ \* \-
        const sym = m[2];
        if (sym === '{' || sym === '}' || sym === '\\') text += sym;
        else if (sym === '~') text += '\u00a0';
        i += 3;
        continue;
      }
      const word = m[3]!; // eslint-disable-line @typescript-eslint/no-non-null-assertion
      const num = m[4] ? parseInt(m[4], 10) : null;
      let consumed = 1 + word.length + (m[4]?.length ?? 0);
      if (src[i + consumed] === ' ') consumed++;
      i += consumed;
      if (skipFallbackAfterUnicode) skipFallbackAfterUnicode = false;
      switch (word) {
        case 'b':
          flushRun(); // ادفع النص المعلق بحالة التنسيق القديمة
          state.bold = num !== 0;
          break;
        case 'i':
          flushRun();
          state.italic = num !== 0;
          break;
        case 'f':
          flushRun();
          state.mono = num === 1;
          break;
        case 'u': {
          flushHex();
          if (num !== null) {
            const code = num < 0 ? num + 65536 : num;
            text += String.fromCodePoint(code);
            skipFallbackAfterUnicode = true;
          }
          break;
        }
        case 'par':
        case 'line':
          flushParagraph('para');
          break;
        case 'sect':
          flushParagraph('para');
          break;
        case 'cell':
          flushCell();
          break;
        case 'row':
          flushRow();
          break;
        case 'outlinelevel':
          state.heading = num !== null && num >= 0 ? num + 1 : null;
          break;
        case 'rtlpar':
        case 'ltrpar':
          break;
        case 'pard':
          // \pard يصفّر خصائص الفقرة ومنها مستوى المخطط التفصيلي
          state.heading = null;
          break;
        case 'ansicpg':
          if (num === 1256 || num === 1252 || num === 1254) codepage = num;
          break;
        case 'tab':
          text += ' ';
          break;
        case 'emdash':
          text += '—';
          break;
        case 'endash':
          text += '–';
          break;
        case 'bullet':
          text += '•';
          break;
        case 'lquote':
        case 'rquote':
          text += '\u2019';
          break;
        case 'ldblquote':
        case 'rdblquote':
          text += '\u201d';
          break;
        default:
          break;
      }
      continue;
    }
    if (ch === '\r' || ch === '\n') { i++; continue; }
    // '?' البديل بعد \uN ليس حرفاً (علامة الاستبدال حسب المواصفة)
    if (skipFallbackAfterUnicode) {
      skipFallbackAfterUnicode = false;
      if (ch === '?') { i++; continue; }
    }
    flushHex();
    text += ch;
    i++;
  }

  flushRun();
  flushPendingTable();
  if (runStack.some((r) => r.text.trim() !== '')) {
    blocks.push({ type: 'paragraph', runs: runStack.filter((r) => r.text.trim() !== '') });
  }
  if (tableRow.length > 0) {
    blocks.push({ type: 'table', rows: [tableRow], header: false });
  }
  return { blocks };
}
