/**
 * محوّل تجريبي للمرحلة 0 فقط — تحويلات نصية حقيقية بلا مكتبات خارجية
 * الهدف: التحقق من عمل النواة الكاملة (سجل → موجه → مشغّل → واجهة) على الجهاز.
 * ⚠️ يُستبدل بمحرك المرحلة 3 الكامل (textWebHandler + mammoth/turndown...).
 */
import type { FormatHandler } from '../../core/graph/types';
import { analyzeBytes, decodeUtf8 } from '../../core/rtl/arabicDetector';
import { baseName, mimeFor } from '../../core/graph/formats';

function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** قالب HTML عربي بسيط مع كشف الاتجاه (نسخة مبكرة من arabicHtmlWrapper) */
function wrapHtmlDocument(title: string, bodyHtml: string, dir: 'rtl' | 'ltr'): string {
  return [
    '<!doctype html>',
    `<html lang="${dir === 'rtl' ? 'ar' : 'en'}" dir="${dir}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    '<style>',
    'body{font-family:system-ui,"Segoe UI",Tahoma,sans-serif;line-height:1.8;',
    'margin:2rem auto;max-width:44rem;padding:0 1.25rem;color:#1e293b;}',
    'h1{border-bottom:2px solid #6366f1;padding-bottom:.35rem;}',
    '</style>',
    '</head>',
    `<body dir="${dir}">`,
    `<h1>${escapeHtml(title)}</h1>`,
    `<pre style="white-space:pre-wrap;font-family:inherit;font-size:1.05rem;">${bodyHtml}</pre>`,
    '</body>',
    '</html>',
  ].join('\n');
}

/** استخراج نص من HTML عبر DOMParser (مع بديل regex إن تعذر) */
function htmlToText(html: string): string {
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script,style').forEach((el) => el.remove());
    const text = doc.body?.textContent ?? '';
    return text.replace(/\n{3,}/g, '\n\n').trim();
  }
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** استخراج نص مبسّط من ماركداون (شطب علامات التنسيق) */
function markdownToText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/```\w*\n?/g, ''))
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_~`>#]+/g, '')
    .replace(/^\s*[-+*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const textDemoHandler: FormatHandler = {
  id: 'demo-text-basic',
  cost: 1,
  tier: 'direct',
  from: ['txt', 'html', 'md'],
  to: ['html', 'txt'],
  supportsBatch: true,
  convert: async (inputs, target) =>
    inputs.map((file) => {
      const base = baseName(file.name);
      if (target === 'html') {
        const text = decodeUtf8(file.bytes);
        const info = analyzeBytes(file.bytes);
        const dir = info?.direction ?? 'ltr';
        const html = wrapHtmlDocument(base, escapeHtml(text), dir);
        return {
          name: `${base}.html`,
          format: 'html' as const,
          mime: mimeFor('html'),
          bytes: encodeUtf8(html),
        };
      }
      // الهدف: txt
      const raw = decodeUtf8(file.bytes);
      const text = file.format === 'html' ? htmlToText(raw) : markdownToText(raw);
      return {
        name: `${base}.txt`,
        format: 'txt' as const,
        mime: mimeFor('txt'),
        bytes: encodeUtf8(text),
      };
    }),
};
