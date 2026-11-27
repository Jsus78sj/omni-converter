/**
 * كودك MHTML (صفحة ويب أحادية الملف MIME) — المرحلة 3
 * كتابة: غلاف multipart/related بجزء text/html مع ترميز quoted-printable
 * (مطابق لمخرجات «حفظ صفحة واحدة» في المتصفحات وWord).
 * قراءة: استخراج الحدود، اختيار جزء text/html الأول، فك QP والترميز.
 */
import { decodeHtml, encodeHtml } from './htmlCodec';
import type { DocumentModel } from './docModel';
import { documentDirection, documentTitle } from './docModel';

const MHTML_BOUNDARY = '----=_omni_part_3f8a';

/** ترميز quoted-printable: البايتات > 127 و = تُكتب =XX مع لف 76 حرفاً */
export function encodeQuotedPrintable(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let out = '';
  let lineLength = 0;
  const pushToken = (token: string) => {
    if (lineLength + token.length > 75) {
      out += '=\r\n';
      lineLength = 0;
    }
    out += token;
    lineLength += token.length;
  };
  for (const byte of bytes) {
    if (byte === 0x3d || byte < 32 || byte > 126) {
      pushToken('=' + byte.toString(16).toUpperCase().padStart(2, '0'));
    } else {
      pushToken(String.fromCharCode(byte));
    }
  }
  return out;
}

/** فك quoted-printable إلى نص UTF-8 */
export function decodeQuotedPrintable(text: string): string {
  const cleaned = text.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] === '=' && i + 2 < cleaned.length + 1) {
      const hex = cleaned.slice(i + 1, i + 3);
      if (/^[0-9a-fA-F]{2}$/.test(hex)) {
        bytes.push(parseInt(hex, 16));
        i += 2;
        continue;
      }
    }
    bytes.push(cleaned.charCodeAt(i));
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(bytes));
}

/** ترميز مستند إلى MHTML */
export function encodeMhtml(doc: DocumentModel): string {
  const html = encodeHtml(doc);
  const qp = encodeQuotedPrintable(html);
  return [
    'MIME-Version: 1.0',
    `Content-Type: multipart/related; type="text/html"; boundary="${MHTML_BOUNDARY}"`,
    '',
    `--${MHTML_BOUNDARY}`,
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    qp,
    '',
    `--${MHTML_BOUNDARY}--`,
    '',
  ].join('\r\n');
}

/** استخراج أول جزء text/html من MHTML وفكّه */
export function decodeMhtmlToHtml(mhtml: string): string {
  const boundaryMatch = mhtml.match(/boundary="?([^"\r\n;]+)"?/i);
  const boundary = boundaryMatch ? boundaryMatch[1] : MHTML_BOUNDARY;
  const sections = mhtml.split('--' + boundary).slice(1);
  for (const section of sections) {
    if (section.startsWith('--')) break; // نهاية الغلاف
    const headerEnd = section.search(/\r?\n\r?\n/);
    if (headerEnd === -1) continue;
    const headers = section.slice(0, headerEnd);
    const content = section.slice(headerEnd).replace(/^\r?\n\r?\n/, '').replace(/\r?\n$/, '');
    const isHtml = /content-type:[^\r\n]*text\/html/i.test(headers);
    const cte = headers.match(/content-transfer-encoding:[^\r\n]*(quoted-printable|base64|7bit|8bit)/i);
    if (!isHtml) continue;
    const encoding = cte?.[1]?.toLowerCase() ?? '7bit';
    if (encoding === 'quoted-printable') return decodeQuotedPrintable(content);
    if (encoding === 'base64') {
      return new TextDecoder('utf-8', { fatal: false }).decode(
        Uint8Array.from(atob(content.replace(/\s+/g, '')), (c) => c.charCodeAt(0)),
      );
    }
    return content;
  }
  throw new Error('MHTML لا يحتوي جزء HTML صالحاً');
}

/** فك MHTML إلى مستند عبر قارئ HTML */
export function decodeMhtml(mhtml: string): DocumentModel {
  return decodeHtml(decodeMhtmlToHtml(mhtml));
}

/** عنوان وأتجاه مستند من MHTML (للواجهة) */
export function mhtmlMeta(doc: DocumentModel): { title: string; dir: 'rtl' | 'ltr' } {
  return { title: documentTitle(doc), dir: documentDirection(doc) };
}
