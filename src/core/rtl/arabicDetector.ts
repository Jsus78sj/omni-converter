/**
 * كشف تلقائي للنصوص العربية واتجاهها — المرحلة 0
 * يُستخدم في واجهة العرض وفي المحوّلات النصية لتقرير dir="rtl".
 */

const ARABIC_RANGE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const LETTER_RANGE = /[\p{L}\p{N}]/gu;

export interface ArabicTextInfo {
  isArabic: boolean;
  /** نسبة الحروف العربية إلى الحروف الظاهرة (0-1) */
  arabicRatio: number;
  direction: 'rtl' | 'ltr';
}

/** تحليل نص معروف إلى ما إذا كان عربياً واتجاهه */
export function analyzeText(text: string): ArabicTextInfo {
  const arabicCount = (text.match(ARABIC_RANGE) ?? []).length;
  const letters = text.match(LETTER_RANGE) ?? [];
  const total = letters.length;
  const ratio = total > 0 ? arabicCount / total : 0;
  // عتبة 25% من الحروف كافية لتقرير اتجاه RTL للمحتوى المختلط
  const isArabic = total > 0 && ratio >= 0.25;
  return { isArabic, arabicRatio: ratio, direction: isArabic ? 'rtl' : 'ltr' };
}

/** فك بايتات كنص UTF-8 آمن */
export function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

const MAX_SNIFF_BYTES = 8192;

/**
 * تحليل بايتات ملف نصي: يعيد null إن بدا ثنائياً (نسبة المحارف غير القابلة للطباعة عالية).
 */
export function analyzeBytes(bytes: Uint8Array): ArabicTextInfo | null {
  const sample = bytes.subarray(0, MAX_SNIFF_BYTES);
  const text = decodeUtf8(sample);
  // نسبة محارف التحكم (باستثناء الجديد/الجدولة) تشير إلى ملف ثنائي
  let control = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 9 || (code > 13 && code < 32) || (code >= 0xfffd && code <= 0xfff0)) control++;
  }
  if (text.length > 0 && control / text.length > 0.15) return null;
  return analyzeText(text);
}
