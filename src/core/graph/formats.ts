/**
 * تعريف الامتدادات و MIME والفئات للـ 23 صيغة — المرحلة 0
 */
import type { FormatId } from './types';

export type FormatHub = 'IMAGE_HUB' | 'SHEET_HUB' | 'DOC_HUB' | 'LAYOUT_HUB';
export type FormatCategory = 'image' | 'sheet' | 'document' | 'layout';

export interface FormatMeta {
  id: FormatId;
  /** الاسم المعروض في الواجهة العربية */
  label: string;
  extensions: string[];
  mime: string;
  hub: FormatHub;
  category: FormatCategory;
  /** ملف ثنائي (وليس نصياً) */
  binary: boolean;
}

export const FORMATS: readonly FormatMeta[] = [
  // ── محور الصور والرسومات المتجهة (7 صيغ) ──
  { id: 'jpg',   label: 'صورة JPEG',          extensions: ['jpg', 'jpeg'], mime: 'image/jpeg',                 hub: 'IMAGE_HUB',  category: 'image',    binary: true },
  { id: 'png',   label: 'صورة PNG',           extensions: ['png'],         mime: 'image/png',                  hub: 'IMAGE_HUB',  category: 'image',    binary: true },
  { id: 'webp',  label: 'صورة WebP',          extensions: ['webp'],        mime: 'image/webp',                 hub: 'IMAGE_HUB',  category: 'image',    binary: true },
  { id: 'bmp',   label: 'صورة BMP',           extensions: ['bmp'],         mime: 'image/bmp',                  hub: 'IMAGE_HUB',  category: 'image',    binary: true },
  { id: 'gif',   label: 'صورة GIF',           extensions: ['gif'],         mime: 'image/gif',                  hub: 'IMAGE_HUB',  category: 'image',    binary: true },
  { id: 'tiff',  label: 'صورة TIFF',          extensions: ['tif', 'tiff'], mime: 'image/tiff',                 hub: 'IMAGE_HUB',  category: 'image',    binary: true },
  { id: 'svg',   label: 'رسم SVG متجهي',      extensions: ['svg'],         mime: 'image/svg+xml',              hub: 'IMAGE_HUB',  category: 'image',    binary: false },

  // ── محور الجداول والبيانات المهيكلة (5 صيغ) ──
  { id: 'xlsx',  label: 'ورقة Excel',         extensions: ['xlsx'],        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', hub: 'SHEET_HUB', category: 'sheet', binary: true },
  { id: 'ods',   label: 'ورقة ODS',           extensions: ['ods'],         mime: 'application/vnd.oasis.opendocument.spreadsheet', hub: 'SHEET_HUB', category: 'sheet', binary: true },
  { id: 'csv',   label: 'قيم CSV',            extensions: ['csv'],         mime: 'text/csv',                   hub: 'SHEET_HUB',  category: 'sheet',    binary: false },
  { id: 'json',  label: 'بيانات JSON',        extensions: ['json'],        mime: 'application/json',           hub: 'SHEET_HUB',  category: 'sheet',    binary: false },
  { id: 'xml',   label: 'بيانات XML',         extensions: ['xml'],         mime: 'application/xml',            hub: 'SHEET_HUB',  category: 'sheet',    binary: false },

  // ── محور المستندات والويب والكتب (8 صيغ) ──
  { id: 'txt',   label: 'نص عادي',            extensions: ['txt'],         mime: 'text/plain',                 hub: 'DOC_HUB',    category: 'document', binary: false },
  { id: 'md',    label: 'ماركداون',           extensions: ['md'],          mime: 'text/markdown',              hub: 'DOC_HUB',    category: 'document', binary: false },
  { id: 'html',  label: 'صفحة HTML',          extensions: ['html', 'htm'], mime: 'text/html',                  hub: 'DOC_HUB',    category: 'document', binary: false },
  { id: 'mhtml', label: 'صفحة MHTML',         extensions: ['mht', 'mhtml'],mime: 'multipart/related',          hub: 'DOC_HUB',    category: 'document', binary: false },
  { id: 'docx',  label: 'مستند Word',         extensions: ['docx'],        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', hub: 'DOC_HUB', category: 'document', binary: true },
  { id: 'rtf',   label: 'مستند RTF',          extensions: ['rtf'],         mime: 'application/rtf',            hub: 'DOC_HUB',    category: 'document', binary: false },
  { id: 'odt',   label: 'مستند ODT',          extensions: ['odt'],         mime: 'application/vnd.oasis.opendocument.text', hub: 'DOC_HUB', category: 'document', binary: true },
  { id: 'epub',  label: 'كتاب EPUB',          extensions: ['epub'],        mime: 'application/epub+zip',       hub: 'DOC_HUB',    category: 'document', binary: true },

  // ── محور التخطيط الثابت والشرائح (3 صيغ) ──
  { id: 'pdf',   label: 'مستند PDF',          extensions: ['pdf'],         mime: 'application/pdf',            hub: 'LAYOUT_HUB', category: 'layout',   binary: true },
  { id: 'pptx',  label: 'عرض PowerPoint',     extensions: ['pptx'],        mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', hub: 'LAYOUT_HUB', category: 'layout', binary: true },
  { id: 'odp',   label: 'عرض ODP',            extensions: ['odp'],         mime: 'application/vnd.oasis.opendocument.presentation', hub: 'LAYOUT_HUB', category: 'layout', binary: true },
];

export const FORMAT_IDS: readonly FormatId[] = FORMATS.map((f) => f.id);

const FORMAT_MAP: Record<FormatId, FormatMeta> = Object.fromEntries(
  FORMATS.map((f) => [f.id, f]),
) as Record<FormatId, FormatMeta>;

/** تجميع المحاور الأربعة للعرض في الواجهة */
export const HUBS: ReadonlyArray<{ id: FormatHub; label: string; formats: readonly FormatMeta[] }> = (
  ['IMAGE_HUB', 'SHEET_HUB', 'DOC_HUB', 'LAYOUT_HUB'] as const
).map((hub) => ({
  id: hub,
  label: hub === 'IMAGE_HUB' ? 'الصور والرسومات'
    : hub === 'SHEET_HUB' ? 'الجداول والبيانات'
    : hub === 'DOC_HUB' ? 'المستندات والويب'
    : 'التخطيط والشرائح',
  formats: FORMATS.filter((f) => f.hub === hub),
}));

export function getFormat(id: FormatId): FormatMeta {
  return FORMAT_MAP[id];
}

/** إيجاد صيغة من الامتدادة (بدون نقطة، غير حساسة لحالة الأحرف) */
export function getFormatByExtension(ext: string): FormatMeta | null {
  const clean = ext.replace(/^\./, '').toLowerCase();
  return FORMATS.find((f) => f.extensions.includes(clean)) ?? null;
}

/** تخمين الصيغة من اسم الملف */
export function guessFormatFromName(name: string): FormatMeta | null {
  const idx = name.lastIndexOf('.');
  if (idx <= 0 || idx === name.length - 1) return null;
  return getFormatByExtension(name.slice(idx + 1));
}

/** الامتدادة الأساسية للصيغة */
export function extensionFor(id: FormatId): string {
  return FORMAT_MAP[id].extensions[0];
}

export function mimeFor(id: FormatId): string {
  return FORMAT_MAP[id].mime;
}

export function isSupportedExtension(ext: string): boolean {
  return getFormatByExtension(ext) !== null;
}

/** الاسم الأساسي للملف دون الامتدادة */
export function baseName(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(0, idx) : name;
}

/** تسمية حجم الملف بالعربية */
export function bytesToSizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ك.ب`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} م.ب`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} ج.ب`;
}
