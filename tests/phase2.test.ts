/**
 * اختبارات المرحلة 2 — محور الجداول والبيانات (XLSX · ODS · CSV · JSON · XML)
 * 1) CSV: كشف الفاصل، الاقتباسات والفواصل والأسطر الجديدة داخل الخلية، BOM، ذهاباً وإياباً
 * 2) XLSX/ODS عبر SheetJS: فك/ترميز مع حفظ الأرقام والتواريخ
 * 3) JSON/XML: شجرة↔شجرة مع الخصائص، وتسطيح جدولي ورفض غير الجدولي
 * 4) المحركات: جولات كاملة عبر convert (xlsx→csv، json→xlsx، xml→json)
 * 5) التوجيه: خريطة المحور الجديد والأوزان وعدم تسرب المراحل اللاحقة
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { decodeCsv, detectDelimiter, encodeCsv, parseCsvText, stringifyCsvText } from '../src/handlers/data/csvCodec';
import { decodeBook, encodeBook } from '../src/handlers/data/sheetCodec';
import { decodeJson, decodeXml, encodeXml, sheetToTree, sheetToXmlTree, tableify } from '../src/handlers/data/xmlCodec';
import { spreadsheetHandler } from '../src/handlers/data/spreadsheetHandler';
import { structuredHandler } from '../src/handlers/data/structuredHandler';
import { structuredToTableHandler } from '../src/handlers/data/structuredToTableHandler';
import { registerDataHandlers } from '../src/handlers/data';
import { registerImageHandlers } from '../src/handlers/image';
import { registerConverter, resetRegistry, findRouteFor, getAvailableTargets } from '../src/core/graph/registry';
import { textDemoHandler } from '../src/handlers/demo/textDemoHandler';
import { extensionFor } from '../src/core/graph/formats';
import type { ConversionFile } from '../src/core/graph/types';

function file(name: string, format: ConversionFile['format'], bytes: Uint8Array): ConversionFile {
  return { name, format, mime: 'application/octet-stream', bytes };
}

function enc(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function dec(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

/** بناء xlsx بايتات عبر SheetJS مباشرة (أداة اختبار) */
function makeXlsx(rows: unknown[][], sheetName = 'ورقة1'): Uint8Array {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows, { cellDates: true }), sheetName);
  return new Uint8Array(XLSX.write(wb, { type: 'array', cellDates: true, bookType: 'xlsx' }));
}

describe('كودك CSV النقي', () => {
  it('كشف الفاصل تلقائياً: فاصلة، فاصلة منقوطة، جدولة', () => {
    expect(detectDelimiter('a,b,c\n1,2,3')).toBe(',');
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
    // الفاصلة داخل اقتباسات لا تُحتسب
    expect(detectDelimiter('"أ,ب";ث')).toBe(';');
  });

  it('فك مع اقتباسات وفواصل وأسطر جديدة داخل الخلية وإسقاط BOM', () => {
    const text = '\uFEFFالاسم,الملاحظة\n"سعيد, أحمد","سطر أول\nسطر ثانٍ"\n"قلت ""مرحباً""",عادي';
    const rows = parseCsvText(text);
    expect(rows[0]).toEqual(['الاسم', 'الملاحظة']);
    expect(rows[1][0]).toBe('سعيد, أحمد');
    expect(rows[1][1]).toBe('سطر أول\nسطر ثانٍ');
    expect(rows[2][0]).toBe('قلت "مرحباً"');
  });

  it('ذهاباً وإياباً يحفظ الخلايا الصعبة (عربي + فاصلة + اقتباس + سطر جديد)', () => {
    const rows: (string | number)[][] = [
      ['المعرف', 'المنتج', 'الوصف'],
      [1, 'قلم', 'حبر أزرق، 0.7مم'],
      [2, 'دفتر', 'غلاف مقوّى\n96 صفحة'],
      [3, 'مسطرة "30سم"', 'بلافتات "م"'],
    ];
    const text = stringifyCsvText(rows);
    const back = parseCsvText(text);
    expect(back).toEqual(rows.map((r) => r.map((c) => String(c))));
  });

  it('الكتابة تضيف BOM والقراءة تُسقطه', () => {
    const bytes = encodeCsv({ name: 'x', rows: [['الاسم'], ['أحمد']] });
    expect(bytes[0]).toBe(0xef);
    expect(bytes[1]).toBe(0xbb);
    expect(bytes[2]).toBe(0xbf);
    const sheet = decodeCsv(bytes, 'x');
    expect(sheet.rows[0][0]).toBe('الاسم');
    expect(sheet.rows[1][0]).toBe('أحمد');
  });

  it('فاصل منقوط صريح في الكتابة والقراءة (الفاصلة العادية لا تحتاج اقتباساً عند ; )', () => {
    const text = stringifyCsvText([['a', 'b'], ['c,d', 'e']], ';');
    expect(text).toBe('a;b\r\nc,d;e');
    expect(parseCsvText(text, ';')).toEqual([['a', 'b'], ['c,d', 'e']]);
    // والفاصلة الموجودة مع فاصل ; بدون اقتباس تفك صحيحاً لأن الفاصل هو ;
  });
});

describe('XLSX/ODS عبر SheetJS', () => {
  const rows = [
    ['الاسم', 'الكمية', 'السعر', 'تاريخ التسليم'],
    ['أحمد', 5, 12.5, new Date(2026, 0, 15)],
    ['سارة', 3, 20, new Date(2026, 5, 2)],
  ];

  it('XLSX: فك كل الأوراق مع حفظ الأرقام والتواريخ، وترميز عودة', () => {
    const bytes = makeXlsx(rows, 'المخزون');
    const book = decodeBook(bytes);
    expect(book.sheets).toHaveLength(1);
    expect(book.sheets[0].name).toBe('المخزون');
    const data = book.sheets[0].rows;
    expect(data[1][0]).toBe('أحمد');
    expect(data[1][1]).toBe(5);
    expect(data[1][2]).toBe(12.5);
    expect(data[1][3]).toBeInstanceOf(Date);
    // ترميز عودة إلى xlsx وقيم مطابقة
    const back = encodeBook(book, 'xlsx');
    const again = decodeBook(back);
    expect(again.sheets[0].rows[1][1]).toBe(5);
    expect((again.sheets[0].rows[1][3] as Date).getFullYear()).toBe(2026);
  });

  it('ODS: كتابة وقراءة عبر SheetJS مع أسماء أوراق عربية', () => {
    const book = { sheets: [{ name: 'المخزون', rows }] };
    const ods = encodeBook(book, 'ods');
    // ترويسة ZIP (PK)
    expect(ods[0]).toBe(0x50);
    expect(ods[1]).toBe(0x4b);
    const back = decodeBook(ods);
    expect(back.sheets[0].rows[1][0]).toBe('أحمد');
    expect(back.sheets[0].rows[1][1]).toBe(5);
  });

  it('أسماء أوراق مكررة تُفرَّد آلياً عند الترميز', () => {
    const book = { sheets: [{ name: 'ورقة', rows: [['a']] }, { name: 'ورقة', rows: [['b']] }] };
    const bytes = encodeBook(book, 'xlsx');
    expect(decodeBook(bytes).sheets.map((s) => s.name)).toEqual(['ورقة', 'ورقة 2']);
  });
});

describe('JSON/XML: الشجرة والتسطيح', () => {
  it('JSON→XML→JSON ذهاباً وإياباً مع خصائص ومصفوفات وقيم رقمية', () => {
    const tree = {
      متجر: {
        '@_المدينة': 'الرياض',
        منتجات: { منتج: [{ '@_رمز': 'p1', الاسم: 'قلم', السعر: 3.5 }, { '@_رمز': 'p2', الاسم: 'دفتر', السعر: 10 }] },
      },
    };
    const xmlBytes = encodeXml(tree, 'متجر');
    expect(dec(xmlBytes)).toContain('<?xml');
    const back = decodeXml(xmlBytes);
    const root = (back['متجر'] ?? back.root ?? back) as typeof tree;
    const products = (root['متجر'] ?? root)['منتجات']['منتج'] as Record<string, unknown>[];
    expect(products[0]['@_رمز']).toBe('p1');
    expect(products[1]['السعر']).toBe(10);
  });

  it('tableify: مصفوفة كائنات → ترويسة بترتيب أول ظهور وصفوف كاملة', () => {
    const rows = tableify([
      { الاسم: 'أحمد', العمر: 30 },
      { الاسم: 'سارة', العمر: 25, المدينة: 'جدة' },
    ]);
    expect(rows[0]).toEqual(['الاسم', 'العمر', 'المدينة']);
    expect(rows[1]).toEqual(['أحمد', 30, null]);
    expect(rows[2]).toEqual(['سارة', 25, 'جدة']);
  });

  it('tableify: كائن مفرد يصبح صف واحد والمصفوفات المتداخلة JSON نص، والقيمة غير الكائنية تُرفض', () => {
    // كائن واحد = سجل واحد → صف واحد (سلوك مفيد ومقصود)
    const rows = tableify({ الاسم: 'أحمد', الكميات: [1, 2], الفرعي: { ب: 1 } });
    expect(rows[0]).toEqual(['الاسم', 'الكميات', 'الفرعي']);
    expect(rows[1][1]).toBe('[1,2]');
    expect(rows[1][2]).toBe('{"ب":1}');
    // سلسلة/رقم مجرد (شجرة غير قابلة للتسطيح إطلاقاً) → رفض واضح
    expect(() => tableify('نص فقط')).toThrow(/غير جدولية/);
    expect(() => tableify(42)).toThrow(/غير جدولية/);
  });

  it('sheetToTree: الصف الأول ترويسة → مصفوفة كائنات، والصفوف الفارغة تُتجاهل', () => {
    const tree = sheetToTree({ name: 'x', rows: [['الاسم', 'السعر'], ['قلم', 3.5], [null, null], ['دفتر', 10]] });
    expect(tree).toEqual([{ الاسم: 'قلم', السعر: 3.5 }, { الاسم: 'دفتر', السعر: 10 }]);
  });

  it('XML جدولي (rows/row) يُفك ويعاد بناؤه عبر sheetToXmlTree', () => {
    const xml = sheetToXmlTree({ name: 'x', rows: [['الاسم', 'السعر'], ['قلم', 3.5]] });
    const bytes = encodeXml(xml, 'rows');
    const tree = decodeXml(bytes) as { rows: { row: Record<string, unknown> | Record<string, unknown>[] } };
    // عنصر واحد: fast-xml-parser يفك إلى كائن لا مصفوفة — كلاهما صالح
    const first = Array.isArray(tree.rows.row) ? tree.rows.row[0] : tree.rows.row;
    expect(first['الاسم']).toBe('قلم');
    expect(first['السعر']).toBe(3.5);
  });

  it('JSON غير صالح يُرفض برسالة واضحة', () => {
    expect(() => decodeJson(enc('{أ: 1}'))).toThrow(/JSON غير صالح/);
  });
});

describe('المحركات: جولات كاملة عبر convert', () => {
  it('spreadsheetHandler: xlsx → csv (BOM + قيم) و xlsx → json (مصفوفة كائنات) و xlsx → xml', async () => {
    const xlsxBytes = makeXlsx([
      ['الاسم', 'الكمية'],
      ['أحمد', 5],
      ['سارة', 3],
    ], 'بيانات');
    const input = file('مخزون.xlsx', 'xlsx', xlsxBytes);

    const csvOut = await spreadsheetHandler.convert([input], 'csv', {});
    expect(csvOut[0].name).toBe('مخزون.csv');
    // BOM في البايتات (TextDecoder يسقاطه افتراضياً)
    expect(csvOut[0].bytes[0]).toBe(0xef);
    expect(csvOut[0].bytes[1]).toBe(0xbb);
    expect(csvOut[0].bytes[2]).toBe(0xbf);
    const csvText = dec(csvOut[0].bytes);
    expect(csvText).toContain('الاسم');
    expect(csvText).toContain('أحمد');

    const jsonOut = await spreadsheetHandler.convert([input], 'json', {});
    expect(jsonOut[0].name).toBe('مخزون.json');
    const tree = JSON.parse(dec(jsonOut[0].bytes)) as Record<string, unknown>[];
    expect(tree).toEqual([{ الاسم: 'أحمد', الكمية: 5 }, { الاسم: 'سارة', الكمية: 3 }]);

    const xmlOut = await spreadsheetHandler.convert([input], 'xml', {});
    expect(xmlOut[0].name).toBe('مخزون.xml');
    expect(dec(xmlOut[0].bytes)).toContain('<الاسم>أحمد</الاسم>');
  });

  it('spreadsheetHandler: csv → ods وods → json — الأرقام القادمة من CSV تبقى نصاً (CSV بلا أنواع)', async () => {
    const csvBytes = encodeCsv({ name: 'قائمة', rows: [['المنتج', 'السعر'], ['دفتر', 10], ['قلم', 3.5]] });
    const odsOut = await spreadsheetHandler.convert([file('قائمة.csv', 'csv', csvBytes)], 'ods', {});
    expect(odsOut[0].name).toBe('قائمة.ods');
    const back = await spreadsheetHandler.convert([file('قائمة.ods', 'ods', odsOut[0].bytes)], 'json', {});
    const tree = JSON.parse(dec(back[0].bytes)) as Record<string, unknown>[];
    expect(tree[0]).toEqual({ المنتج: 'دفتر', السعر: '10' });
    expect(tree[1]['المنتج']).toBe('قلم');
  });

  it('spreadsheetHandler: xlsx متعدد الأوراق → xlsx يحفظ كل الأوراق بترتيبها', async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['أ'], [1]]), 'الأولى');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['ب'], [2]]), 'الثانية');
    const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
    const out = await spreadsheetHandler.convert([file('متعدد.xlsx', 'xlsx', bytes)], 'xlsx', {});
    const book = decodeBook(out[0].bytes);
    expect(book.sheets.map((s) => s.name)).toEqual(['الأولى', 'الثانية']);
    expect(book.sheets[1].rows[1][0]).toBe(2);
  });

  it('structuredHandler: xml → json وjson → xml مع خصائص', async () => {
    const xmlBytes = enc('<مستخدم id="7"><الاسم>أحمد</الاسم><أعمار><عمر>30</عمر><عمر>25</عمر></أعمار></مستخدم>');
    const jsonOut = await structuredHandler.convert([file('u.xml', 'xml', xmlBytes)], 'json', {});
    const tree = JSON.parse(dec(jsonOut[0].bytes)) as Record<string, unknown>;
    const user = (tree['مستخدم'] ?? tree.root ?? tree) as Record<string, unknown>;
    expect(user['@_id']).toBe(7);
    expect(user['الاسم']).toBe('أحمد');
    const ages = (user['أعمار'] as Record<string, unknown>)['عمر'];
    expect(ages).toEqual([30, 25]);
  });

  it('structuredToTableHandler: json مصفوفة كائنات → xlsx → csv بفاصل منقوط', async () => {
    const jsonBytes = enc(JSON.stringify([{ المنتج: 'قلم', السعر: 3.5 }, { المنتج: 'دفتر', السعر: 10 }]));
    const xlsxOut = await structuredToTableHandler.convert(
      [file('منتجات.json', 'json', jsonBytes)],
      'xlsx',
      {},
    );
    expect(xlsxOut[0].name).toBe('منتجات.xlsx');
    const csvOut = await spreadsheetHandler.convert(
      [file('منتجات.xlsx', 'xlsx', xlsxOut[0].bytes)],
      'csv',
      { delimiter: ';' },
    );
    const text = dec(csvOut[0].bytes).replace(/^\uFEFF/, '');
    expect(text).toContain('المنتج;السعر');
    expect(text).toContain('قلم;3.5');
  });

  it('structuredToTableHandler: json غير جدولي (قيمة مجردة) يفشل برسالة توجيهية', async () => {
    const jsonBytes = enc('"نص فقط"');
    await expect(
      structuredToTableHandler.convert([file('شجرة.json', 'json', jsonBytes)], 'csv', {}),
    ).rejects.toThrow(/غير جدولية/);
  });

  it('التسجيل المزدوج آمن (idempotent) في registerDataHandlers', () => {
    registerConverter(textDemoHandler);
    registerDataHandlers();
    registerDataHandlers(); // الاستدعاء الثاني لا يكرر المحركات
    // النصي التجريبي + محركات البيانات الثلاثة فقط
    expect(findRouteFor('csv', 'xlsx')).not.toBeNull();
    // لا تكرار في الأهداف
    const targets = getAvailableTargets('csv');
    expect(new Set(targets).size).toBe(targets.length);
    expect(targets.length).toBe(4);
  });
});

describe('توجيه محور الجداول (المرحلة 2)', () => {
  it('خريطة الأهداف: لكل جدولي 4 أهداف ولكل مهيكل 4 أهداف، وكلها بوزن 1', () => {
    registerDataHandlers();
    expect([...getAvailableTargets('xlsx')].sort()).toEqual(['csv', 'json', 'ods', 'xml']);
    expect([...getAvailableTargets('ods')].sort()).toEqual(['csv', 'json', 'xlsx', 'xml']);
    expect([...getAvailableTargets('csv')].sort()).toEqual(['json', 'ods', 'xlsx', 'xml']);
    expect([...getAvailableTargets('json')].sort()).toEqual(['csv', 'ods', 'xlsx', 'xml']);
    expect([...getAvailableTargets('xml')].sort()).toEqual(['csv', 'json', 'ods', 'xlsx']);
    for (const [src, dst] of [['xlsx', 'ods'], ['csv', 'json'], ['json', 'xml'], ['xml', 'csv'], ['json', 'xlsx']]) {
      expect(findRouteFor(src as never, dst as never)!.totalCost).toBe(1);
    }
    expect(findRouteFor('csv', 'json')!.steps[0].handlerId).toBe('data-spreadsheet-sheetjs');
    expect(findRouteFor('json', 'xml')!.steps[0].handlerId).toBe('data-tree-jsonxml');
    expect(findRouteFor('json', 'xlsx')!.steps[0].handlerId).toBe('data-tree-to-table');
  });

  it('لا تسرب لمسارات المراحل اللاحقة (مستندات/شرائح/OCR) وامتدادات صحيحة', () => {
    registerDataHandlers();
    expect(findRouteFor('xlsx', 'docx')).toBeNull();
    expect(findRouteFor('csv', 'pdf')).toBeNull();
    expect(findRouteFor('json', 'txt', { allowOcr: true })).toBeNull();
    expect(findRouteFor('xml', 'html', { allowOcr: true })).toBeNull();
    expect(extensionFor('xlsx')).toBe('xlsx');
    expect(extensionFor('ods')).toBe('ods');
  });

  it('التكامل مع محور الصور يبقى سليماً بعد تسجيل البيانات', () => {
    registerImageHandlers();
    registerDataHandlers();
    expect(findRouteFor('png', 'jpg')).not.toBeNull();
    expect(findRouteFor('png', 'pdf')).not.toBeNull();
    expect(findRouteFor('pdf', 'png')).not.toBeNull();
    // الجداول لا تصل للصور بعد (الجسور العابرة في المرحلة 4)
    expect(findRouteFor('xlsx', 'png')).toBeNull();
    expect(findRouteFor('png', 'csv')).toBeNull();
  });
});

afterEach(() => {
  resetRegistry();
});
