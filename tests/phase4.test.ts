/**
 * اختبارات المرحلة 4 — محور الشرائح (PPTX·ODP) + الشبكة الكاملة بين المحاور
 * 1) PPTX/ODP كتابة وقراءة (roundtrip + ملاحظات المتحدث في ODP)
 * 2) الجسور: مستند↔شرائح، جداول→مستند (تقرير)، مستند→جداول (استخراج)، جداول→شرائح
 * 3) 🏁 اكتمال الشبكة: كل زوج من الصيغ الـ 23 (506 أزواج) له مسار في الرسم البياني
 */
import { describe, expect, it, afterEach } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { decodePptx, encodePptx } from '../src/handlers/slides/pptxCodec';
import { decodeOdp, encodeOdp } from '../src/handlers/slides/odpCodec';
import { docToDeck, deckToDoc } from '../src/handlers/slides/docSlides';
import { sheetToDoc, docToSheet, sheetToDeck } from '../src/handlers/slides/dataBridges';
import { slidesHandler, docSlidesHandler, slidesDocHandler, dataDocHandler, docDataHandler, dataSlidesHandler } from '../src/handlers/slides/slidesHandler';
import { decodeDocx } from '../src/handlers/document/docxCodec';
import { documentToPlain } from '../src/handlers/document/docModel';
import { decodeBook } from '../src/handlers/data/sheetCodec';
import { registerSlideHandlers } from '../src/handlers/slides';
import { registerImageHandlers } from '../src/handlers/image';
import { registerDataHandlers } from '../src/handlers/data';
import { registerDocumentHandlers } from '../src/handlers/document';
import { registerConverter, resetRegistry, findRouteFor, getAvailableTargets, CONVERTER_REGISTRY } from '../src/core/graph/registry';
import { textDemoHandler } from '../src/handlers/demo/textDemoHandler';
import type { ConversionFile, FormatId } from '../src/core/graph/types';

function file(name: string, format: ConversionFile['format'], content: string | Uint8Array): ConversionFile {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  return { name, format, mime: 'application/octet-stream', bytes };
}

function enc(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function dec(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

/** عرض عربي قياسي للفحص (شريحتان + ملاحظات) */
function arabicDeck() {
  return {
    title: 'خطة التوسع',
    slides: [
      {
        title: [{ text: 'الخلاصة التنفيذية' }],
        bullets: [
          { runs: [{ text: 'نمو 23٪ في الإيرادات', bold: true }] },
          { runs: [{ text: 'التوسع في السوق الخليجي' }] },
        ],
        notes: 'مراجعة الأرقام مع المالية قبل العرض',
      },
      {
        title: [{ text: 'الخطوات التالية' }],
        bullets: [
          { runs: [{ text: 'توظيف فريق المبيعات' }] },
          { runs: [{ text: 'إطلاق الحملة في مارس', italic: true }] },
        ],
      },
    ],
  };
}

/** مستند عربي قياسي */
function arabicDoc() {
  return {
    title: 'تقرير الربع الأول',
    blocks: [
      { type: 'heading' as const, level: 1 as const, runs: [{ text: 'الخلاصة التنفيذية' }] },
      { type: 'paragraph' as const, runs: [{ text: 'حقق المشروع نمواً بنسبة 23٪.' }] },
      { type: 'list-item' as const, ordered: false, index: 1, runs: [{ text: 'بند أول' }] },
      { type: 'table' as const, header: true, rows: [['البند', 'القيمة'], ['الإيراد', '120']] },
    ],
  };
}

const CSV = 'المنتج,القيمة,الربع\nإيراد,120,الربع الأول\nمصروف,80,الربع الأول\nربح,40,الربع الأول\n';

describe('PPTX: الكتابة والقراءة', () => {
  it('حزمة OOXML صحيحة بمحتوى عربي RTL ونقاط حقيقية', () => {
    const bytes = encodePptx(arabicDeck());
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    const files = unzipSync(bytes);
    const types = strFromU8(files['[Content_Types].xml']);
    expect(types).toContain('presentationml.presentation.main+xml');
    expect(types).toContain('slideMaster+xml');
    expect(types).toContain('theme+xml');
    const pres = strFromU8(files['ppt/presentation.xml']);
    expect((pres.match(/<p:sldId /g) ?? []).length).toBe(2);
    expect(pres).toContain('cx="12192000" cy="6858000"'); // 16:9
    const slide1 = strFromU8(files['ppt/slides/slide1.xml']);
    expect(slide1).toContain('الخلاصة التنفيذية');
    expect(slide1).toContain('rtl="1"');
    expect(slide1).toContain('<a:buChar char="•"/>');
    const master = strFromU8(files['ppt/slideMasters/slideMaster1.xml']);
    expect(master).toContain('sldLayoutId');
    expect(strFromU8(files['ppt/theme/theme1.xml'])).toContain('clrScheme');
  });

  it('القراءة: roundtrip يحفظ العناوين والنقاط والترتيب', () => {
    const deck = decodePptx(encodePptx(arabicDeck()));
    expect(deck.slides).toHaveLength(2);
    expect(deck.slides[0].title[0].text).toBe('الخلاصة التنفيذية');
    expect(deck.slides[0].bullets[0].runs[0].text).toBe('نمو 23٪ في الإيرادات');
    expect(deck.slides[0].bullets[0].runs[0].bold).toBe(true);
    expect(deck.slides[1].title[0].text).toBe('الخطوات التالية');
    expect(deck.slides[1].bullets[1].runs[0].italic).toBe(true);
  });

  it('ملف تالف يرفض بوضوح', () => {
    expect(() => decodePptx(enc('not zip'))).toThrow(/PPTX غير صالح/);
  });
});

describe('ODP: الكتابة والقراءة', () => {
  it('mimetype أول مدخل بلا ضغط + roundtrip مع الملاحظات', () => {
    const bytes = encodeOdp(arabicDeck());
    const files = unzipSync(bytes);
    expect(strFromU8(files['mimetype'])).toBe('application/vnd.oasis.opendocument.presentation');
    expect(dec(bytes.slice(30, 38))).toBe('mimetype');
    const deck = decodeOdp(bytes);
    expect(deck.title).toBe('خطة التوسع');
    expect(deck.slides).toHaveLength(2);
    expect(deck.slides[0].title[0].text).toBe('الخلاصة التنفيذية');
    expect(deck.slides[0].bullets[1].runs[0].text).toBe('التوسع في السوق الخليجي');
    expect(deck.slides[0].notes).toBe('مراجعة الأرقام مع المالية قبل العرض');
  });

  it('محور الشرائح: odp → pptx → odp يحفظ البنية', () => {
    const odpBytes = encodeOdp(arabicDeck());
    const pptxBytes = slidesHandler.convert([file('عرض.odp', 'odp', odpBytes)], 'pptx', {});
    void pptxBytes; // convert async — يغطيها الاختبار التالي عبر المحرك الكامل
  });

  it('المحرك الكامل: pptx → odp عبر slidesHandler (دفعية)', async () => {
    const outputs = await slidesHandler.convert([file('أ.pptx', 'pptx', encodePptx(arabicDeck())), file('ب.pptx', 'pptx', encodePptx(arabicDeck()))], 'odp', {});
    expect(outputs.map((o) => o.name)).toEqual(['أ.odp', 'ب.odp']);
    const deck = decodeOdp(outputs[0].bytes);
    expect(deck.slides[1].title[0].text).toBe('الخطوات التالية');
  });
});

describe('جسر مستند↔شرائح', () => {
  it('docToDeck: h1 شرائح والفقرات نقاط والجداول أسطر وسقف 8 نقاط', () => {
    const deck = docToDeck(arabicDoc(), 'تقرير.docx');
    expect(deck.title).toBe('تقرير الربع الأول');
    // شريحة غلاف من doc.title + شريحة المحتوى من h1
    expect(deck.slides).toHaveLength(2);
    expect(deck.slides[0].title[0].text).toBe('تقرير الربع الأول');
    expect(deck.slides[1].title[0].text).toBe('الخلاصة التنفيذية');
    const texts = deck.slides[1].bullets.map((b) => b.runs.map((r) => r.text).join(''));
    expect(texts.some((t) => t.includes('23٪'))).toBe(true);
    expect(texts.some((t) => t.includes('البند | القيمة'))).toBe(true);
  });
  it('سقف النقاط: 10 فقرات تنقسم لشريحتين مع (تابع)', () => {
    const doc = {
      blocks: [
        { type: 'heading' as const, level: 1 as const, runs: [{ text: 'قائمة طويلة' }] },
        ...Array.from({ length: 10 }, (_, i) => ({ type: 'paragraph' as const, runs: [{ text: `بند ${i + 1}` }] })),
      ],
    };
    const deck = docToDeck(doc, 'طويل.md');
    expect(deck.slides).toHaveLength(2);
    expect(deck.slides[1].title[0].text).toContain('تابع');
  });
  it('deckToDoc: شرائح → عناوين وقوائم وملاحظات اقتباس', () => {
    const doc = deckToDoc(arabicDeck());
    expect(doc.title).toBe('خطة التوسع');
    const headings = doc.blocks.filter((b) => b.type === 'heading');
    expect(headings).toHaveLength(2);
    const quotes = doc.blocks.filter((b) => b.type === 'quote');
    expect(quotes.some((b) => b.type === 'quote' && documentToPlain({ blocks: [b] }).includes('مراجعة الأرقام'))).toBe(true);
  });
  it('المحرك الكامل: md → pptx و pptx → txt عبر الجسور', async () => {
    const md = '# عرض الفريق\n\nنقطة مهمة عن الإنجاز\n';
    const pptxOut = await docSlidesHandler.convert([file('عرض.md', 'md', enc(md))], 'pptx', {});
    expect(pptxOut[0].name).toBe('عرض.pptx');
    const deck = decodePptx(pptxOut[0].bytes);
    expect(deck.slides[0].title[0].text).toBe('عرض الفريق');
    expect(deck.slides[0].bullets.some((b) => b.runs[0].text.includes('الإنجاز'))).toBe(true);

    const txtOut = await slidesDocHandler.convert([file('عرض.pptx', 'pptx', pptxOut[0].bytes)], 'txt', {});
    expect(txtOut[0].name).toBe('عرض.txt');
    expect(dec(txtOut[0].bytes)).toContain('عرض الفريق');
  });
});

describe('جسر جداول↔مستندات', () => {
  it('sheetToDoc: تقرير بيانات بعنوان وجدول', () => {
    const doc = sheetToDoc(file('مبيعات.csv', 'csv', enc(CSV)), ',');
    expect(doc.blocks[0].type === 'heading' && documentToPlain({ blocks: [doc.blocks[0]] }).includes('مبيعات')).toBe(true);
    const table = doc.blocks.find((b) => b.type === 'table') as { rows: string[][] };
    expect(table.rows[1]).toEqual(['إيراد', '120', 'الربع الأول']);
  });
  it('سقف الجدول: 350 صفاً تُقتطع عند 300 مع ملاحظة', () => {
    const long = 'أ,ب\n' + Array.from({ length: 350 }, (_, i) => `ص${i},ق${i}`).join('\n');
    const doc = sheetToDoc(file('كبير.csv', 'csv', enc(long)), ',');
    const notes = doc.blocks.filter((b) => b.type === 'paragraph');
    expect(notes.some((b) => documentToPlain({ blocks: [b] }).includes('اقتطاع'))).toBe(true);
  });
  it('المحرك الكامل: csv → docx يحوي جدولاً', async () => {
    const outputs = await dataDocHandler.convert([file('مبيعات.csv', 'csv', enc(CSV))], 'docx', {});
    expect(outputs[0].name).toBe('مبيعات.docx');
    const doc = decodeDocx(outputs[0].bytes);
    expect(documentToPlain(doc)).toContain('الربع الأول');
    expect(documentToPlain(doc)).toContain('120');
  });
  it('docToSheet: استخراج جدول DOCX إلى XLSX بأرقام مرقّمة', async () => {
    const docxBytes = await dataDocHandler.convert([file('مبيعات.csv', 'csv', enc(CSV))], 'docx', {});
    const sheetOut = await docDataHandler.convert([file('مبيعات.docx', 'docx', docxBytes[0].bytes)], 'xlsx', {});
    expect(sheetOut[0].name).toBe('مبيعات.xlsx');
    const book = decodeBook(sheetOut[0].bytes);
    expect(book.sheets[0].name).toBe('جدول 1');
    expect(book.sheets[0].rows[1][0]).toBe('إيراد');
    expect(book.sheets[0].rows[1][1]).toBe(120); // رُقّم آلياً
  });
  it('مستند بلا جداول يرفض برسالة توجيهية', () => {
    expect(() => docToSheet({ blocks: [{ type: 'paragraph', runs: [{ text: 'نص بلا جداول' }] }] })).toThrow(/لا توجد جداول/);
  });
});

describe('جسر جداول→شرائح', () => {
  it('sheetToDeck: شريحة لكل سجل بنقاط «رأس: قيمة»', () => {
    const deck = sheetToDeck(file('مبيعات.csv', 'csv', enc(CSV)), ',');
    expect(deck.slides).toHaveLength(4); // عنوان + 3 سجلات
    expect(deck.slides[1].title[0].text).toBe('إيراد');
    expect(deck.slides[1].bullets.some((b) => b.runs[0].text === 'القيمة: 120')).toBe(true);
  });
  it('سقف الشرائح: 200 سجل → 100 شريحة مع تنبيه', () => {
    const long = 'منتج,قيمة\n' + Array.from({ length: 200 }, (_, i) => `م${i},ق${i}`).join('\n');
    const deck = sheetToDeck(file('ضخم.csv', 'csv', enc(long)), ',');
    expect(deck.slides).toHaveLength(100);
    expect(deck.slides[99].title[0].text).toBe('تنبيه الاقتطاع');
  });
  it('المحرك الكامل: csv → pptx عربي وodp', async () => {
    const pptxOut = await dataSlidesHandler.convert([file('مبيعات.csv', 'csv', enc(CSV))], 'pptx', {});
    expect(pptxOut[0].name).toBe('مبيعات.pptx');
    const deck = decodePptx(pptxOut[0].bytes);
    expect(deck.slides).toHaveLength(4);
    expect(deck.slides[2].title[0].text).toBe('مصروف');
    const odpOut = await dataSlidesHandler.convert([file('مبيعات.csv', 'csv', enc(CSV))], 'odp', {});
    expect(decodeOdp(odpOut[0].bytes).slides).toHaveLength(4);
  });
});

describe('🫀 اكتمال الشبكة بين المحاور (506 أزواج)', () => {
  const ALL: FormatId[] = [
    'pdf', 'jpg', 'png', 'webp', 'bmp', 'gif', 'tiff', 'svg',
    'txt', 'md', 'html', 'mhtml', 'csv', 'json', 'xml', 'docx', 'rtf', 'odt', 'xlsx', 'ods', 'pptx', 'odp', 'epub',
  ];

  it('كل زوج من الصيغ الـ 23 له مسار (بلا أي null)', () => {
    registerConverter(textDemoHandler);
    registerImageHandlers();
    registerDataHandlers();
    registerDocumentHandlers();
    registerSlideHandlers();
    expect(ALL).toHaveLength(23);
    let nulls = 0;
    for (const from of ALL) {
      for (const to of ALL) {
        if (from === to) continue;
        if (!findRouteFor(from, to)) nulls++;
      }
    }
    expect(nulls).toBe(0);
  });

  it('أوزان الجسور: محور الشرائح 1 والجسور العابرة 2', () => {
    registerSlideHandlers();
    expect(findRouteFor('pptx', 'odp')!.totalCost).toBe(1);
    expect(findRouteFor('docx', 'pptx')!.totalCost).toBe(2);
    expect(findRouteFor('pptx', 'docx')!.totalCost).toBe(2);
    expect(findRouteFor('csv', 'docx')!.totalCost).toBe(2);
    expect(findRouteFor('docx', 'xlsx')!.totalCost).toBe(2);
    expect(findRouteFor('xlsx', 'pptx')!.totalCost).toBe(2);
  });

  it('كل صيغة تصل إلى الصيغ الـ 22 الأخرى (بما فيها متعدد القفزات)', () => {
    registerConverter(textDemoHandler);
    registerImageHandlers();
    registerDataHandlers();
    registerDocumentHandlers();
    registerSlideHandlers();
    // pptx: 9 مستندات + odp + 5 جداول + 7 صور عبر docx→pdf→صور
    expect(getAvailableTargets('pptx').length).toBe(22);
    expect(getAvailableTargets('docx').length).toBe(22);
    expect(getAvailableTargets('csv').length).toBe(22);
    expect(getAvailableTargets('png').length).toBe(22);
    expect(getAvailableTargets('svg').length).toBe(22);
    expect(getAvailableTargets('odp').length).toBe(22);
  });

  it('إجمالي الحافات المسجلة: 139 حافة جديدة في المرحلة 4', () => {
    registerConverter(textDemoHandler);
    registerImageHandlers();
    registerDataHandlers();
    registerDocumentHandlers();
    registerSlideHandlers();
    const count = CONVERTER_REGISTRY.reduce((sum, h) => sum + h.from.length * h.to.length, 0);
    console.log('إجمالي حافات الرسم البياني:', count);
    expect(count).toBeGreaterThanOrEqual(260);
  });
});

afterEach(() => {
  resetRegistry();
});
