/**
 * جسر PDF للمستندات — المرحلة 3 (الجسر العربي)
 * قراءة: pdfjs-dist استخراج النص سطراً سطراً (بلا canvas، يعمل في Node والمتصفح)
 * مع كشف العناوين من حجم الخط وترتيب الأسطر يميناً/يساراً حسب اللغة.
 * كتابة: المسار الأصلي على أندرويد عبر WebViewPdfPlugin (طباعة HTML نظامية
 * بتشكيل عربي كامل)، وعلى الويب html2canvas بصفحات من كتل غير مقطوعة + pdf-lib.
 */
import { encodeHtml } from './htmlCodec';
import type { DocumentModel, DocBlock, TextRun } from './docModel';
import { documentDirection } from './docModel';

type PdfjsModule = typeof import('pdfjs-dist');

const IS_NODE = typeof process !== 'undefined' && !!(process as { versions?: { node?: string } }).versions?.node;

/** تحميل pdfjs: بناء legacy في Node (عامل زائف عبر مسار الملف) وفي المتصفح Worker مضمّن */
async function loadPdfjs(): Promise<PdfjsModule> {
  if (IS_NODE) {
    const legacy = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfjsModule;
    const { createRequire } = await import('node:module');
    const require_ = createRequire(import.meta.url);
    legacy.GlobalWorkerOptions.workerSrc = require_.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs');
    return legacy;
  }
  const mod = await import('pdfjs-dist');
  mod.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();
  return mod;
}

const ARABIC_RE = /[\u0600-\u06FF]/;

// ─── القراءة: PDF → DocumentModel ────────────────────────────────────

interface PdfLineItem {
  str: string;
  x: number;
  size: number;
}

/** استخراج نص PDF إلى مستند (سطر فقرة، خط أكبر من الوسيط عنوان) */
export async function pdfToDocument(bytes: Uint8Array): Promise<DocumentModel> {
  const pdfjsLib = await loadPdfjs();
  // نسخة مستقلة: pdfjs ينقل المصفوفة إلى العامل فيفصلها عن الملف الأصلي
  const pdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const blocks: DocBlock[] = [];
  const sizes: number[] = [];

  for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
    const page = await pdf.getPage(pageNo);
    const content = await page.getTextContent();
    // تجميع العناصر حسب السطر (y مقرب)
    const lineMap = new Map<number, PdfLineItem[]>();
    for (const item of content.items) {
      if (!('str' in item)) continue;
      const str = (item as { str: string }).str;
      if (str.trim() === '') continue;
      const transform = (item as { transform: number[] }).transform;
      const y = Math.round(transform[5]);
      const size = Math.abs(transform[3]) || 10;
      sizes.push(size);
      const list = lineMap.get(y) ?? [];
      list.push({ str, x: transform[4], size });
      lineMap.set(y, list);
    }
    // الأسطر من الأعلى للأسفل (y يتناقص نحو أسفل الصفحة)
    const ys = [...lineMap.keys()].sort((a, b) => b - a);
    for (const y of ys) {
      const items = lineMap.get(y)!;
      const lineText = items.map((i) => i.str).join(' ');
      const rtl = ARABIC_RE.test(lineText);
      // داخل السطر: LTR يسار→يمين، RTL يمين→يسار
      const sorted = [...items].sort((a, b) => (rtl ? b.x - a.x : a.x - b.x));
      const text = sorted
        .map((i) => i.str)
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      if (text === '') continue;
      const size = Math.max(...items.map((i) => i.size));
      const runs: TextRun[] = [{ text }];
      if (size > median(sizes) * 1.25) {
        blocks.push({ type: 'heading', level: size > median(sizes) * 1.6 ? 1 : 2, runs });
      } else {
        blocks.push({ type: 'paragraph', runs });
      }
    }
  }
  return { blocks };
}

function median(values: number[]): number {
  if (values.length === 0) return 10;
  const sorted = [...values].sort((a, b) => a - b);
  // الوسيط الأدنى: لا يرفع العتبة مع العدد الزوجي (حتى يبقى العنوان الأكبر مميزاً)
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

// ─── الكتابة: DocumentModel → PDF ────────────────────────────────────

const A4_WIDTH_PX = 794; // 210mm @96dpi
const A4_HEIGHT_PX = 1123; // 297mm @96dpi
const PAGE_MARGIN_PX = 48;

/** HTML الجسر: عرض ثابت بعرض A4 للطباعة (استثناء مقصود لمسار الرقاقة) */
export function bridgeHtml(doc: DocumentModel): string {
  const html = encodeHtml(doc);
  return html.replace(
    '</style>',
    `body{max-width:none;width:${A4_WIDTH_PX - PAGE_MARGIN_PX * 2}px;box-sizing:border-box}</style>`,
  );
}

/**
 * كتابة PDF على أندرويد عبر الجسر الأصلي (WebView → ملف PDF في الكاش)
 * وتعيد null على الويب أو عند فشل الإضافة ليُستخدم المسار الاحتياطي.
 */
async function nativePdf(html: string): Promise<Uint8Array | null> {
  try {
    const { Capacitor, registerPlugin } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return null;
    const WebViewPdf = registerPlugin<{ generate(o: { html: string; fileName: string }): Promise<{ base64: string }> }>('WebViewPdf');
    const result = await WebViewPdf.generate({ html, fileName: `omni-${Date.now()}.pdf` });
    if (!result?.base64) return null;
    return Uint8Array.from(atob(result.base64), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** قياس وتقسيم الكتل إلى صفحات (كل كتلة كاملة غير مقطوعة) */
async function layoutPages(doc: DocumentModel): Promise<string[][]> {
  const html = bridgeHtml(doc);
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${A4_WIDTH_PX}px;visibility:hidden;`;
  const sheet = document.createElement('div');
  sheet.innerHTML = html;
  const body = sheet.querySelector('body');
  const source = (body ?? sheet) as HTMLElement;
  source.style.cssText = `width:${A4_WIDTH_PX}px;margin:0;padding:${PAGE_MARGIN_PX}px;box-sizing:border-box;`;
  host.appendChild(sheet);
  document.body.appendChild(host);

  try {
    const budget = A4_HEIGHT_PX - PAGE_MARGIN_PX * 2;
    const elements = [...source.children].filter((el) => el.tagName !== 'STYLE');
    const pages: string[][] = [];
    let current: string[] = [];
    let used = 0;
    for (const el of elements) {
      const height = el.getBoundingClientRect().height + 8; // هامش تقريبي للفواصل
      if (current.length > 0 && used + height > budget) {
        pages.push(current);
        current = [];
        used = 0;
      }
      current.push(el.outerHTML);
      used += height;
    }
    if (current.length > 0) pages.push(current);
    if (pages.length === 0) pages.push(['']);
    return pages;
  } finally {
    host.remove();
  }
}

/** كتابة PDF عبر المسار الويبي: html2canvas لكل صفحة ثم pdf-lib */
async function webPdf(doc: DocumentModel): Promise<Uint8Array> {
  const { default: html2canvas } = await import('html2canvas');
  const { PDFDocument } = await import('pdf-lib');
  const pages = await layoutPages(doc);
  const template = bridgeHtml(doc);
  const dir = documentDirection(doc) === 'rtl' ? 'rtl' : 'ltr';

  const pdfDoc = await PDFDocument.create();
  for (const pageBlocks of pages) {
    const pageHtml = template.replace(
      /<body[^>]*>([\s\S]*)<\/body>/i,
      `<body dir="${dir}">${pageBlocks.join('\n')}</body>`,
    );
    const host = document.createElement('div');
    host.style.cssText = `position:fixed;left:-20000px;top:0;width:${A4_WIDTH_PX}px;`;
    const sheet = document.createElement('div');
    sheet.innerHTML = pageHtml;
    const source = (sheet.querySelector('body') ?? sheet) as HTMLElement;
    source.style.cssText = `width:${A4_WIDTH_PX}px;margin:0;padding:${PAGE_MARGIN_PX}px;box-sizing:border-box;background:#fff;`;
    host.appendChild(sheet);
    document.body.appendChild(host);
    try {
      const canvas = await html2canvas(source, {
        scale: 1.5,
        backgroundColor: '#ffffff',
        logging: false,
        useCORS: true,
      });
      const png = canvas.toDataURL('image/png');
      const image = await pdfDoc.embedPng(png);
      const page = pdfDoc.addPage([595.28, 841.89]); // A4 بالنقاط
      const scale = Math.min(595.28 / canvas.width, 841.89 / canvas.height);
      const w = canvas.width * scale;
      const h = canvas.height * scale;
      // محاذاة علوية: المحتوى يبدأ من أعلى الصفحة لا من المنتصف
      page.drawImage(image, { x: (595.28 - w) / 2, y: 841.89 - h, width: w, height: h });
    } finally {
      host.remove();
    }
  }
  return pdfDoc.save();
}

/** كتابة مستند إلى PDF: أصلي إن توفر وإلا ويب */
export async function documentToPdf(doc: DocumentModel): Promise<Uint8Array> {
  const native = await nativePdf(bridgeHtml(doc));
  if (native) return native;
  return webPdf(doc);
}

/** هل المسار الأصلي للجسر متاح؟ (للعرض في الواجهة) */
export async function isNativePdfBridgeAvailable(): Promise<boolean> {
  try {
    const { Capacitor } = await import('@capacitor/core');
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}
