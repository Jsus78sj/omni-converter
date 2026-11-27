/**
 * اختبارات المرحلة 1 — محور الصور والجسور نحو PDF
 * 1) كودك BMP نقي: ترميز/فك مع الحشو والأبعاد الفردية
 * 2) كودك TIFF عبر UTIF: ترميز/فك
 * 3) ترميز GIF عبر gifenc (ترويسة ملف صالحة)
 * 4) دمج صور في PDF عبر pdf-lib وقراءة عدد الصفحات عودة
 * 5) التوجيه: فتح مسارات محور الصور الأربعة وعدم تسرب مراحل لاحقة
 */
import { afterEach, describe, expect, it } from 'vitest';
import { deflateSync } from 'node:zlib';
import { decodeBmp, encodeBmp } from '../src/handlers/image/bmpCodec';
import { decodeTiff, encodeTiff } from '../src/handlers/image/tiffCodec';
import { encodeGif } from '../src/handlers/image/gifCodec';
import { PDFDocument } from 'pdf-lib';
import {
  CONVERSION_MAP,
  getAvailableTargets,
  getRouteTier,
  listConverters,
  resetRegistry,
  unregisterConverter,
} from '../src/core/graph/registry';
import { findRouteFor } from '../src/core/graph/registry';
import { registerImageHandlers } from '../src/handlers/image';

/** توليد صورة RGBA اختبارية بمحتوى قابل للتحقق */
function testImage(width: number, height: number): { width: number; height: number; rgba: Uint8Array } {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      rgba[i] = (x * 7) & 255;
      rgba[i + 1] = (y * 5) & 255;
      rgba[i + 2] = 90;
      rgba[i + 3] = 255;
    }
  }
  return { width, height, rgba };
}

/** كاتب PNG مصغّر (فلتر 0) لاختبارات pdf-lib في Node بلا Canvas */
function makePng(width: number, height: number): Uint8Array {
  const crcTable = buildCrcTable();
  const crc32 = (data: Uint8Array): number => {
    let c = 0xffffffff;
    for (const b of data) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Uint8Array): Uint8Array => {
    const len = new Uint8Array(4);
    new DataView(len.buffer).setUint32(0, data.length);
    const body = new Uint8Array(type.length + data.length);
    body.set(new TextEncoder().encode(type), 0);
    body.set(data, type.length);
    const crc = new Uint8Array(4);
    new DataView(crc.buffer).setUint32(0, crc32(body));
    const out = new Uint8Array(len.length + body.length + crc.length);
    out.set(len); out.set(body, 4); out.set(crc, 4 + body.length);
    return out;
  };
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width); dv.setUint32(4, height);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = new Uint8Array(height * (1 + width * 4));
  let p = 0;
  for (let y = 0; y < height; y++) {
    raw[p++] = 0; // فلتر None
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      raw[p++] = i & 255; raw[p++] = 255; raw[p++] = 0; raw[p++] = 255;
    }
  }
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const idat = deflateSync(raw);
  const parts = [sig, chunk('IHDR', ihdr), chunk('IDAT', new Uint8Array(idat)), chunk('IEND', new Uint8Array(0))];
  const total = parts.reduce((s, a) => s + a.length, 0);
  const png = new Uint8Array(total);
  let o = 0;
  for (const part of parts) { png.set(part, o); o += part.length; }
  return png;
}

function buildCrcTable(): Uint32Array {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}

describe('كودك BMP النقي', () => {
  it('ترميز وفك ذهاباً وإياباً بأبعاد زوجية', () => {
    const img = testImage(64, 32);
    const bmp = encodeBmp(img);
    expect(bmp[0]).toBe(0x42);
    expect(bmp[1]).toBe(0x4d);
    const decoded = decodeBmp(bmp);
    expect(decoded.width).toBe(64);
    expect(decoded.height).toBe(32);
    expect(decoded.rgba[0]).toBe(img.rgba[0]);
    expect(decoded.rgba[1]).toBe(img.rgba[1]);
    expect(decoded.rgba[2]).toBe(img.rgba[2]);
    // آخر بكسل
    const last = (64 * 32 - 1) * 4;
    expect(decoded.rgba[last]).toBe(img.rgba[last]);
  });

  it('يعمل مع عرض فردي (حشو 4 بايتات صحيح)', () => {
    const img = testImage(13, 7);
    const decoded = decodeBmp(encodeBmp(img));
    expect(decoded.width).toBe(13);
    expect(decoded.height).toBe(7);
    // بكسل منتصف الصف الأخير (الصف الأخير في الأعلى بعد الفك)
    const i = (6 * 13 + 6) * 4;
    expect(decoded.rgba[i]).toBe(img.rgba[i]);
  });

  it('يرفض ملفات غير BMP وضغطاً غير مدعوم', () => {
    expect(() => decodeBmp(new TextEncoder().encode('ليس BMP'))).toThrow(/لا تطابق/);
    const img = testImage(4, 4);
    const bmp = encodeBmp(img);
    // تبديل قيمة الضغط إلى BI_RLE8=1
    const view = new DataView(bmp.buffer);
    view.setUint32(30, 1, true);
    expect(() => decodeBmp(bmp)).toThrow(/غير مدعوم/);
  });
});

describe('كودك TIFF عبر UTIF', () => {
  it('ترميز وفك ذهاباً وإياباً', () => {
    const img = testImage(20, 10);
    const tiff = encodeTiff(img);
    expect(tiff.length).toBeGreaterThan(100);
    const decoded = decodeTiff(tiff);
    expect(decoded.width).toBe(20);
    expect(decoded.height).toBe(10);
    const i = (5 * 20 + 10) * 4;
    expect(decoded.rgba[i]).toBe(img.rgba[i]);
    expect(decoded.rgba[i + 1]).toBe(img.rgba[i + 1]);
  });
});

describe('ترميز GIF عبر gifenc', () => {
  it('يُنتج ترويسة GIF صالحة', () => {
    const gif = encodeGif(testImage(16, 16));
    const header = new TextDecoder().decode(gif.subarray(0, 6));
    expect(header.startsWith('GIF8')).toBe(true);
    expect(gif.length).toBeGreaterThan(50);
  });
});

describe('دمج الصور في PDF عبر pdf-lib', () => {
  it('صورتان PNG → PDF من صفحتين، والقراءة عودة تعمل', async () => {
    const png1 = makePng(30, 40);
    const png2 = makePng(50, 20);
    const pdf = await PDFDocument.create();
    for (const png of [png1, png2]) {
      const embed = await pdf.embedPng(png);
      const page = pdf.addPage([embed.width, embed.height]);
      page.drawImage(embed, { x: 0, y: 0, width: embed.width, height: embed.height });
    }
    const bytes = await pdf.save();
    expect(bytes.length).toBeGreaterThan(400);
    const reloaded = await PDFDocument.load(bytes);
    expect(reloaded.getPageCount()).toBe(2);
    expect(reloaded.getPage(0).getWidth()).toBe(30);
    expect(reloaded.getPage(1).getWidth()).toBe(50);
  });
});

describe('توجيه محور الصور (المرحلة 1)', () => {
  it('المسارات الستة داخل المحور مباشرة بوزن 1', () => {
    registerImageHandlers();
    const route = findRouteFor('png', 'jpg');
    expect(route).not.toBeNull();
    expect(route!.totalCost).toBe(1);
    expect(route!.steps[0].handlerId).toBe('image-raster-canvas');
    expect(getRouteTier('tiff', 'webp')).toBe('direct');
    expect(getRouteTier('bmp', 'png')).toBe('direct');
    expect(getRouteTier('gif', 'jpg')).toBe('direct');
    expect(getRouteTier('webp', 'tiff')).toBe('direct');
  });

  it('SVG يُصيَّر إلى PNG/JPG/WebP مباشرة ويصل PDF عبر الدمج', () => {
    registerImageHandlers();
    expect(findRouteFor('svg', 'png')!.totalCost).toBe(1);
    expect(findRouteFor('svg', 'png')!.steps[0].handlerId).toBe('svg-render-webview');
    expect(findRouteFor('svg', 'webp')!.totalCost).toBe(1);
    expect(findRouteFor('svg', 'pdf')!.totalCost).toBe(3);
    expect(findRouteFor('svg', 'pdf')!.steps[0].handlerId).toBe('images-to-pdf-lib');
    // SVG ليس هدفاً في أي مسار
    expect(findRouteFor('png', 'svg')).toBeNull();
  });

  it('دمج الصور في PDF بوزن 3 وتصيير PDF عودة بوزن 3', () => {
    registerImageHandlers();
    const toPdf = findRouteFor('jpg', 'pdf');
    expect(toPdf!.totalCost).toBe(3);
    expect(toPdf!.tier).toBe('direct'); // خطوة واحدة رغم وزن الجسر 3
    expect(toPdf!.steps[0].handlerId).toBe('images-to-pdf-lib');
    const fromPdf = findRouteFor('pdf', 'png');
    expect(fromPdf!.totalCost).toBe(3);
    // خطوة واحدة → شارة مباشر (الوزن 3 يظهر في مخطط المسار)
    expect(fromPdf!.tier).toBe('direct');
    expect(fromPdf!.steps[0].handlerId).toBe('pdf-rasterize-pdfjs');
    // PDF → GIF/BMP تصل عبر جسر png داخل المحور (2 خطوات بوزن 4)
    const pdfToGif = findRouteFor('pdf', 'gif');
    expect(pdfToGif!.totalCost).toBe(4);
    expect(pdfToGif!.steps.map((s) => s.handlerId)).toEqual(['pdf-rasterize-pdfjs', 'image-raster-canvas']);
    expect(findRouteFor('pdf', 'bmp')!.totalCost).toBe(4);
  });

  it('لا تسرب لمسارات المراحل اللاحقة (جداول/مستندات/شرائح/OCR)', () => {
    registerImageHandlers();
    expect(findRouteFor('jpg', 'xlsx')).toBeNull();
    expect(findRouteFor('png', 'docx')).toBeNull();
    expect(findRouteFor('pdf', 'xlsx')).toBeNull();
    expect(findRouteFor('jpg', 'txt', { allowOcr: true })).toBeNull();
    expect(findRouteFor('pdf', 'txt', { allowOcr: true })).toBeNull();
  });

  it('خريطة التحويلات: لكل صورة نقطية 6 أهداف (5 صور أخرى + PDF)', () => {
    registerImageHandlers();
    for (const src of ['jpg', 'png', 'webp', 'bmp', 'gif', 'tiff'] as const) {
      const targets = [...getAvailableTargets(src)];
      expect(targets, `مصدر ${src}`).toHaveLength(6);
      expect(targets).toContain('pdf');
      expect(CONVERSION_MAP[src]).toBeDefined();
    }
    // SVG: 3 أهداف مباشرة + بقية الصور عبر جسر png + PDF = 7 أهداف
    const svgTargets = [...getAvailableTargets('svg')];
    expect(svgTargets).toHaveLength(7);
    expect(findRouteFor('svg', 'png')!.totalCost).toBe(1);
    expect(findRouteFor('svg', 'tiff')!.totalCost).toBe(2); // عبر png
    expect(findRouteFor('svg', 'pdf')!.totalCost).toBe(3);
    // PDF يصل إلى الصور الست جميعها: 4 مباشرة (png/jpg/webp/tiff) + bmp/gif عبر جسر png
    const pdfTargets = [...getAvailableTargets('pdf')];
    expect(pdfTargets).toHaveLength(6);
    expect(findRouteFor('pdf', 'bmp')!.totalCost).toBe(4);
    expect(findRouteFor('pdf', 'tiff')!.totalCost).toBe(3);
  });

  it('إزالة المحركات تُغلق مساراتها: الجسر عبر PDF يبقي الصور موصولة حتى إزالة التصيير', () => {
    registerImageHandlers();
    // إزالة المحرك النقطي فقط: png→jpg يبقى عبر جسر pdf (png→pdf→jpg) بوزن 6
    unregisterConverter('image-raster-canvas');
    const viaPdf = findRouteFor('png', 'jpg');
    expect(viaPdf).not.toBeNull();
    expect(viaPdf!.totalCost).toBe(6);
    expect(viaPdf!.steps.map((s) => s.handlerId)).toEqual(['images-to-pdf-lib', 'pdf-rasterize-pdfjs']);
    // إزالة محرك التصيير أيضاً: لا يوجد مسار نقطي↔نقطي بعد الآن
    unregisterConverter('pdf-rasterize-pdfjs');
    expect(findRouteFor('png', 'jpg')).toBeNull();
    // والدمج نحو PDF مستقل ويعمل
    expect(findRouteFor('png', 'pdf')).not.toBeNull();
    // محرك SVG مستقل تماماً عن المحرك النقطي ويبقى يعمل
    expect(findRouteFor('svg', 'png')).not.toBeNull();
  });

  it('التسجيل المزدوج آمن (idempotent)', () => {
    registerImageHandlers();
    const countAfterFirst = listConverters().length;
    registerImageHandlers(); // الاستدعاء الثاني لا يكرر المحركات
    expect(listConverters().length).toBe(countAfterFirst);
    expect(countAfterFirst).toBe(4);
    // لا تكرار في الخريطة
    const targets = getAvailableTargets('png');
    expect(new Set(targets).size).toBe(targets.length);
    expect([...targets]).toContain('jpg');
  });
});

afterEach(() => {
  resetRegistry();
});
