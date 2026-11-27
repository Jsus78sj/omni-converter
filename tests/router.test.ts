/**
 * اختبارات نواة التوجيه — المرحلة 0
 * 1) تسجيل آلي وتوليد CONVERSION_MAP
 * 2) عبور المسارات لجميع الصيغ الـ 23 (23×22 = 506 مساراً) بمحاكاة مصفوفة الخطة
 * 3) اختيار Dijkstra للأرخص وتجنّب OCR إلا عند الضرورة
 * 4) تنفيذ runner.ts فعلياً مع التقدم والإلغاء والتهيئة الكسولة
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ConversionFile, FormatHandler, FormatId } from '../src/core/graph/types';
import {
  CONVERSION_MAP,
  buildEdges,
  findRouteFor,
  getAvailableTargets,
  getRouteTier,
  registerConverter,
  resetRegistry,
  unregisterConverter,
} from '../src/core/graph/registry';
import { FORMATS, FORMAT_IDS } from '../src/core/graph/formats';
import { routeTierOf } from '../src/core/graph/router';
import {
  runConversion,
  ConversionAbortedError,
  renameForFormat,
} from '../src/core/pipeline/runner';

/** إنشاء FormatHandler محاكٍ (بدون منطق تحويل حقيقي — اختبار توجيه فقط) */
function mockHandler(
  id: string,
  cost: number,
  tier: FormatHandler['tier'],
  from: FormatId[],
  to: FormatId[],
  extra: Partial<FormatHandler> = {},
): FormatHandler {
  return {
    id,
    cost,
    tier,
    from,
    to,
    convert: async (inputs, target) =>
      inputs.map((f) => ({ ...f, name: `${f.name}.out`, format: target })),
    ...extra,
  };
}

/**
 * تسجيل مصفوفة الخطة الكاملة كمحاكيات — تمثل ما ستضيفه المراحل 1-5 فعلياً
 * (ضمن نفس المحور cost=1، جسر بين المحاور cost=3، تصيير بصري cost=5، OCR cost=10)
 */
function registerPlannedMatrix(): void {
  const IMAGES: FormatId[] = ['jpg', 'png', 'webp', 'bmp', 'gif', 'tiff'];
  // المرحلة 1: محور الصور
  registerConverter(mockHandler('mock:imageRaster', 1, 'direct', IMAGES, IMAGES));
  registerConverter(mockHandler('mock:svgRender', 1, 'direct', ['svg'], ['png', 'jpg', 'webp']));
  registerConverter(mockHandler('mock:imagesToPdf', 3, 'direct', [...IMAGES, 'svg'], ['pdf']));
  registerConverter(mockHandler('mock:pdfRasterize', 3, 'multi-step', ['pdf'], ['png', 'jpg', 'webp', 'tiff']));
  // المرحلة 2: محور الجداول
  registerConverter(mockHandler('mock:sheetHub', 1, 'direct', ['xlsx', 'ods', 'csv'], ['xlsx', 'ods', 'csv']));
  registerConverter(mockHandler('mock:structuredData', 1, 'direct', ['csv', 'json', 'xml'], ['csv', 'json', 'xml']));
  registerConverter(mockHandler('mock:sheetToDoc', 3, 'direct', ['xlsx', 'ods', 'csv', 'json', 'xml'], ['html', 'md', 'pdf']));
  // المرحلة 3: محور المستندات والجسور
  registerConverter(mockHandler('mock:textWeb', 1, 'direct', ['txt', 'md', 'html', 'mhtml'], ['txt', 'md', 'html', 'mhtml']));
  registerConverter(mockHandler('mock:officeDocRead', 3, 'multi-step', ['docx', 'rtf', 'odt'], ['html', 'txt', 'md']));
  registerConverter(mockHandler('mock:officeDocWrite', 3, 'multi-step', ['html', 'txt', 'md'], ['docx', 'rtf', 'odt']));
  registerConverter(mockHandler('mock:epubRead', 3, 'multi-step', ['epub'], ['html', 'txt']));
  registerConverter(mockHandler('mock:epubWrite', 3, 'multi-step', ['html'], ['epub']));
  registerConverter(mockHandler('mock:htmlToPdf', 3, 'direct', ['html'], ['pdf']));
  registerConverter(mockHandler('mock:pdfText', 3, 'multi-step', ['pdf'], ['txt', 'html']));
  // المرحلة 4: الشرائح والجسور العابرة
  registerConverter(mockHandler('mock:slidesHub', 1, 'direct', ['pptx', 'odp'], ['pptx', 'odp']));
  registerConverter(mockHandler('mock:slidesOut', 3, 'multi-step', ['pptx', 'odp'], ['pdf', 'txt']));
  registerConverter(mockHandler('mock:slidesRender', 5, 'multi-step', ['pptx', 'odp'], ['png', 'jpg']));
  registerConverter(mockHandler('mock:pdfToSlides', 5, 'multi-step', ['pdf'], ['pptx', 'odp']));
  registerConverter(mockHandler('mock:pdfToSheet', 5, 'multi-step', ['pdf'], ['xlsx']));
  // المرحلة 5: حافة OCR الموزونة
  registerConverter(
    mockHandler('mock:ocr', 10, 'direct', [...IMAGES, 'pdf'], ['txt', 'docx', 'md', 'csv'], { requiresOcr: true }),
  );
}

const IMG = 'صورة-عربية.txt';

function textFile(name: string, text: string): ConversionFile {
  return { name, format: 'txt', mime: 'text/plain', bytes: new TextEncoder().encode(text) };
}

beforeEach(() => {
  resetRegistry();
});

afterEach(() => {
  resetRegistry();
});

describe('السجل والتوليد الآلي لخريطة التحويلات', () => {
  it('يحوي تعريفاً كاملاً للـ 23 صيغة مع امتداداتها', () => {
    expect(FORMATS).toHaveLength(23);
    expect(FORMAT_IDS).toHaveLength(23);
    expect(FORMAT_IDS.every((id) => FORMATS.some((f) => f.id === id))).toBe(true);
  });

  it('CONVERSION_MAP يتبع المسارات المباشرة فور التسجيل', () => {
    expect(getAvailableTargets('png')).toHaveLength(0);
    registerConverter(mockHandler('mock:raster', 1, 'direct', ['png'], ['webp', 'jpg']));
    // الأهداف مرتبة حسب ترتيب تعريف الصيغ في FORMATS (jpg قبل webp)
    expect([...getAvailableTargets('png')]).toEqual(['jpg', 'webp']);
    expect(getRouteTier('png', 'webp')).toBe('direct');
    // الإزالة تحدّث الخريطة تلقائياً
    unregisterConverter('mock:raster');
    expect(getAvailableTargets('png')).toHaveLength(0);
  });

  it('يرفض تسجيل محوّل مكرر أو ناقص الخصائص', () => {
    registerConverter(mockHandler('mock:a', 1, 'direct', ['txt'], ['html']));
    expect(() => registerConverter(mockHandler('mock:a', 1, 'direct', ['md'], ['html']))).toThrow(/بنفس المعرف/);
    expect(() => mockHandler('mock:b', 0, 'direct', ['txt'], ['html'])).not.toThrow();
    expect(() =>
      registerConverter({ ...mockHandler('mock:b', 0, 'direct', ['txt'], ['html']) }),
    ).toThrow(/≥ 1/);
    expect(() => registerConverter(mockHandler('mock:c', 1, 'direct', [], ['html']))).toThrow(/مصدر/);
    expect(() => registerConverter(mockHandler('mock:d', 1, 'direct', ['txt'], []))).toThrow(/هدف/);
  });

  it('بناء الحواف يتجاهل الأزواج المتطابقة ولا يكرر الصيغة نحو نفسها', () => {
    registerConverter(mockHandler('mock:h', 1, 'direct', ['txt', 'html'], ['html', 'txt']));
    const edges = buildEdges();
    expect(edges.every((e) => e.from !== e.to)).toBe(true);
    expect(edges).toHaveLength(2); // txt→html و html→txt فقط
  });
});

describe('التوجيه بـ Dijkstra عبر الصيغ الـ 23', () => {
  beforeEach(() => {
    registerPlannedMatrix();
  });

  it('جميع مسارات مصفوفة الخطة قابلة للعبور باستثناء SVG كهدف (484 مساراً)', () => {
    // SVG هدف غير مدعوم في الخطة: المحركات تُصيّر SVG إلى صور/PDF وليس العكس
    let routable = 0;
    let missing: string[] = [];
    for (const src of FORMAT_IDS) {
      for (const dst of FORMAT_IDS) {
        if (src === dst) continue;
        const route = findRouteFor(src, dst, { allowOcr: true });
        if (route && route.steps.length > 0) routable++;
        else missing.push(`${src}→${dst}`);
      }
    }
    expect(missing.every((m) => m.endsWith('→svg'))).toBe(true);
    expect(routable).toBe(484); // 506 − 22 زوجاً نحو svg
  });

  it('المسار المباشر داخل نفس المحور خطوة واحدة بوزن 1', () => {
    const route = findRouteFor('png', 'webp');
    expect(route).not.toBeNull();
    expect(route!.steps).toHaveLength(1);
    expect(route!.totalCost).toBe(1);
    expect(route!.tier).toBe('direct');
    expect(route!.steps[0].handlerId).toBe('mock:imageRaster');
  });

  it('Dijkstra يختار المسار الأرخص بين بدائل متعددة', () => {
    // svg→png مباشر (1) أرخص من svg→pdf→png (3+3)
    const route = findRouteFor('svg', 'png');
    expect(route!.totalCost).toBe(1);
    expect(route!.steps).toHaveLength(1);
    // xlsx→pdf عبر جسر المحور (3) أرخص من أي مسار مرور بنصوص
    const route2 = findRouteFor('xlsx', 'pdf');
    expect(route2!.totalCost).toBe(3);
  });

  it('المسار متعدد الخطوات مثل DOCX→PDF يمر عبر HTML بلا OCR', () => {
    const route = findRouteFor('docx', 'pdf');
    expect(route).not.toBeNull();
    expect(route!.steps.map((s) => s.to)).toEqual(['html', 'pdf']);
    expect(route!.tier).toBe('multi-step');
    expect(route!.steps.some((s) => s.tier === 'ocr')).toBe(false);
  });

  it('حافة OCR لا تُستخدم بوجود مسار نصي مباشر (PDF→DOCX)', () => {
    const route = findRouteFor('pdf', 'docx');
    expect(route).not.toBeNull();
    expect(route!.tier).not.toBe('ocr');
    expect(route!.totalCost).toBeLessThan(10);
  });

  it('OCR حلاً أخيراً فقط في مصفوفة مصغّرة: JPG→DOCX يرفض بلا OCR ويعتمده معه', () => {
    // مصفوفة مستقلة: صورة → (لا نص مباشر) → OCR فقط هو الطريق
    resetRegistry();
    registerConverter(mockHandler('mock:solo-ocr', 10, 'direct', ['jpg'], ['txt', 'docx'], { requiresOcr: true }));
    expect(findRouteFor('jpg', 'docx', { allowOcr: false })).toBeNull();
    const route = findRouteFor('jpg', 'docx', { allowOcr: true });
    expect(route).not.toBeNull();
    expect(route!.tier).toBe('ocr');
    expect(route!.totalCost).toBe(10);
  });

  it('XLSX→PNG مسار بصري متعدد الخطوات عبر PDF', () => {
    const route = findRouteFor('xlsx', 'png');
    expect(route).not.toBeNull();
    expect(route!.tier).toBe('multi-step');
    expect(route!.steps.length).toBeGreaterThanOrEqual(2);
  });

  it('routeTierOf يطبق قواعد الشارات الثلاث', () => {
    const s = (from: FormatId, to: FormatId, tier: 'direct' | 'ocr' = 'direct') => ({
      from,
      to,
      handlerId: 'x',
      cost: 1,
      tier,
    });
    expect(routeTierOf([s('png', 'webp')])).toBe('direct');
    expect(routeTierOf([s('docx', 'html'), s('html', 'pdf')])).toBe('multi-step');
    expect(routeTierOf([s('jpg', 'txt', 'ocr'), s('txt', 'docx')])).toBe('ocr');
  });
});

describe('خريطة CONVERSION_MAP الآلية', () => {
  beforeEach(() => {
    registerPlannedMatrix();
  });

  it('لكل مصدر قائمة أهداف كاملة مع شارة جودة (21 هدفاً؛ svg بلا أهداف نحو له)', () => {
    // SVG ليس هدفاً في أي مسار → 21 هدفاً لكل مصدر، بينما svg كمصدر لديه 22
    for (const src of FORMAT_IDS) {
      const targets = CONVERSION_MAP[src];
      expect(targets, `مصدر ${src} بلا أهداف`).toBeDefined();
      expect(targets!.length).toBe(src === 'svg' ? 22 : 21);
      expect(targets!.includes(src)).toBe(false);
    }
    expect(getRouteTier('png', 'webp')).toBe('direct');
    expect(getRouteTier('docx', 'png')).toBe('multi-step');
    expect(getRouteTier('jpg', 'docx')).toBe('multi-step'); // عبر pdf→txt→docx في المصفوفة الكاملة
  });
});

describe('مشغّل الخطوط runner.ts', () => {
  let initCalls: string[];

  function realTextHandler(
    id: string,
    from: FormatId[],
    to: FormatId[],
    delayMs = 0,
  ): FormatHandler {
    return {
      id,
      cost: 1,
      tier: 'direct',
      from,
      to,
      init: async () => {
        initCalls.push(id);
      },
      convert: async (inputs, target, _options, onProgress, signal) => {
        if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
        if (signal?.aborted) throw new ConversionAbortedError();
        onProgress?.({ percent: 100, stage: `${id} أنجز` });
        return inputs.map((f) => ({
          name: `${f.name.split('.')[0]}.${target}`,
          format: target,
          mime: 'text/plain',
          bytes: new TextEncoder().encode(`${new TextDecoder().decode(f.bytes)}|${id}`),
        }));
      },
    };
  }

  beforeEach(() => {
    initCalls = [];
    resetRegistry();
  });

  it('ينفذ مساراً متعدد الخطوات فعلياً مع تقدم كامل', async () => {
    registerConverter(realTextHandler('h:txt-html', ['txt'], ['html']));
    registerConverter(realTextHandler('h:html-txt', ['html'], ['txt']));
    const route = findRouteFor('txt', 'txt');
    // لا مسار من txt إلى نفسه — نبنيه يدوياً للاختبار
    expect(route).toBeNull();
    const manualRoute = {
      steps: [
        { from: 'txt' as FormatId, to: 'html' as FormatId, handlerId: 'h:txt-html', cost: 1, tier: 'direct' as const },
        { from: 'html' as FormatId, to: 'txt' as FormatId, handlerId: 'h:html-txt', cost: 1, tier: 'direct' as const },
      ],
      totalCost: 2,
      tier: 'multi-step' as const,
    };
    const stages: string[] = [];
    let lastPercent = 0;
    const outputs = await runConversion([textFile(IMG, 'مرحبا')], manualRoute, {
      onProgress: (p) => {
        stages.push(p.stage);
        lastPercent = p.percent;
      },
    });
    expect(outputs).toHaveLength(1);
    expect(outputs[0].format).toBe('txt');
    expect(new TextDecoder().decode(outputs[0].bytes)).toBe('مرحبا|h:txt-html|h:html-txt');
    expect(lastPercent).toBe(100);
    expect(manualRoute.steps).toHaveLength(2);
  });

  it('التهيئة الكسولة (init) تُستدعى مرة واحدة لكل محوّل', async () => {
    registerConverter(realTextHandler('h:a', ['txt'], ['html']));
    const route = {
      steps: [{ from: 'txt' as FormatId, to: 'html' as FormatId, handlerId: 'h:a', cost: 1, tier: 'direct' as const }],
      totalCost: 1,
      tier: 'direct' as const,
    };
    await runConversion([textFile('a.txt', 'x')], route);
    await runConversion([textFile('b.txt', 'y')], route);
    expect(initCalls).toEqual(['h:a']);
  });

  it('الإلغاء عبر AbortSignal يرمي ConversionAbortedError', async () => {
    registerConverter(realTextHandler('h:slow', ['txt'], ['html'], 30));
    const route = {
      steps: [{ from: 'txt' as FormatId, to: 'html' as FormatId, handlerId: 'h:slow', cost: 1, tier: 'direct' as const }],
      totalCost: 1,
      tier: 'direct' as const,
    };
    const controller = new AbortController();
    const promise = runConversion([textFile('c.txt', 'نص')], route, { signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toThrow(ConversionAbortedError);
  });

  it('يرفض مساراً بلا خطوات أو محوّلاً غير مسجّل أو ناتجاً بصيغة مخالفة', async () => {
    await expect(runConversion([textFile('d.txt', 'x')], { steps: [], totalCost: 0, tier: 'direct' })).rejects.toThrow(
      /لا يحتوي على أي خطوة/,
    );
    await expect(
      runConversion([textFile('e.txt', 'x')], {
        steps: [{ from: 'txt', to: 'html', handlerId: 'h:missing', cost: 1, tier: 'direct' }],
        totalCost: 1,
        tier: 'direct',
      }),
    ).rejects.toThrow(/غير مسجّل/);
    registerConverter({
      id: 'h:bad',
      cost: 1,
      tier: 'direct',
      from: ['txt'],
      to: ['html'],
      convert: async () => [
        { name: 'x.html', format: 'pdf' as FormatId, mime: 'application/pdf', bytes: new Uint8Array(0) },
      ],
    });
    await expect(
      runConversion([textFile('f.txt', 'x')], {
        steps: [{ from: 'txt', to: 'html', handlerId: 'h:bad', cost: 1, tier: 'direct' }],
        totalCost: 1,
        tier: 'direct',
      }),
    ).rejects.toThrow(/بدلاً من/);
  });

  it('renameForFormat يحافظ على الاسم الأساسي ويغيّر الامتدادة', () => {
    const renamed = renameForFormat({ ...textFile(IMG, 'x'), format: 'html' }, 'html');
    expect(renamed.name).toBe('صورة-عربية.html');
    const again = renameForFormat(renamed, 'html');
    expect(again.name).toBe('صورة-عربية.html');
  });
});
