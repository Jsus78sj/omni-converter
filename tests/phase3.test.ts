/**
 * اختبارات المرحلة 3 — محور المستندات والجسر العربي (9 صيغ × 8 أهداف)
 * 1) كودكات النص: TXT/MD/HTML/MHTML ذهاباً وإياباً بالعربية
 * 2) RTF: \uN و\'hh(cp1256) والجداول وتخطي الوجهات
 * 3) DOCX/ODT/EPUB: حزم ZIP صحيحة (mimetype أولاً بلا ضغط) + roundtrip
 * 4) PDF: استخراج النص عبر pdfjs (Node) لكتابة pdf-lib
 * 5) المحرك الموحد: مسارات كاملة + دفعية + التوجيه (8 أهداف لكل مصدر)
 */
import { describe, expect, it, afterEach } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { unzipSync, strFromU8 } from 'fflate';
import { isArabicText, documentDirection, documentToPlain } from '../src/handlers/document/docModel';
import { decodeTxt, encodeTxt } from '../src/handlers/document/txtCodec';
import { decodeMd, encodeMd } from '../src/handlers/document/mdCodec';
import { decodeHtml, encodeHtml } from '../src/handlers/document/htmlCodec';
import { decodeMhtml, encodeMhtml, decodeQuotedPrintable, encodeQuotedPrintable } from '../src/handlers/document/mhtmlCodec';
import { decodeRtf, encodeRtf } from '../src/handlers/document/rtfCodec';
import { decodeDocx, encodeDocx } from '../src/handlers/document/docxCodec';
import { decodeOdt, encodeOdt } from '../src/handlers/document/odtCodec';
import { decodeEpub, encodeEpub } from '../src/handlers/document/epubCodec';
import { pdfToDocument } from '../src/handlers/document/pdfBridge';
import { documentHandler } from '../src/handlers/document/documentHandler';
import { registerDocumentHandlers } from '../src/handlers/document';
import { resetRegistry, findRouteFor, getAvailableTargets } from '../src/core/graph/registry';
import { registerDataHandlers } from '../src/handlers/data';
import { registerImageHandlers } from '../src/handlers/image';
import type { ConversionFile } from '../src/core/graph/types';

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

/** مستند عربي قياسي للفحص (كل أنواع الكتل) */
function arabicDoc() {
  return {
    title: 'تقرير الربع الأول',
    blocks: [
      { type: 'heading' as const, level: 1 as const, runs: [{ text: 'الخلاصة التنفيذية' }] },
      { type: 'paragraph' as const, runs: [{ text: 'حقق ' }, { text: 'المشروع', bold: true }, { text: ' نمواً بنسبة ' }, { text: '23٪', italic: true }, { text: ' هذا العام.' }] },
      { type: 'list-item' as const, ordered: false, index: 1, runs: [{ text: 'أول بند مهم' }] },
      { type: 'list-item' as const, ordered: false, index: 2, runs: [{ text: 'بند ثانٍ مع رابط', link: 'https://example.com' }] },
      { type: 'list-item' as const, ordered: true, index: 1, runs: [{ text: 'خطوة أولى' }] },
      { type: 'quote' as const, runs: [{ text: 'الجودة قبل السرعة' }] },
      { type: 'code' as const, text: 'npm run build' },
      { type: 'table' as const, header: true, rows: [['البند', 'القيمة'], ['الإيراد', '120 ألف'], ['المصروف', '80 ألف']] },
      { type: 'divider' as const },
    ],
  };
}

describe('النموذج الموحد', () => {
  it('كشف العربية والاتجاه والنص الخام', () => {
    expect(isArabicText('مرحبا بالعالم')).toBe(true);
    expect(isArabicText('Hello World 2026')).toBe(false);
    expect(documentDirection(arabicDoc())).toBe('rtl');
    expect(documentDirection({ blocks: [{ type: 'paragraph', runs: [{ text: 'English doc' }] }] })).toBe('ltr');
    const plain = documentToPlain(arabicDoc());
    expect(plain).toContain('الخلاصة التنفيذية');
    expect(plain).toContain('- أول بند مهم');
    expect(plain).toContain('البند | القيمة');
  });
});

describe('TXT', () => {
  it('ذهاباً وإياباً يحفظ الأسطر العربية', () => {
    const text = 'السطر الأول\nالسطر الثاني\n\nالسطر الثالث\n';
    const doc = decodeTxt(text);
    expect(doc.blocks).toHaveLength(3);
    expect(encodeTxt(doc)).toContain('السطر الثاني');
    expect(encodeTxt(decodeTxt(encodeTxt(doc)))).toBe(encodeTxt(doc));
  });
  it('العناوين تحتوي خطاً سفلياً في TXT', () => {
    const out = encodeTxt(arabicDoc());
    expect(out).toContain('الخلاصة التنفيذية');
    expect(out).toMatch(/الخلاصة التنفيذية\n=+/);
  });
});

describe('MD', () => {
  it('الكتابة: عناوين وقوائم وجداول وتنسيق', () => {
    const md = encodeMd(arabicDoc());
    expect(md).toContain('# الخلاصة التنفيذية');
    // doc.title لا يظهر في MD (الاستقرار أهم) — يظهر في html/odt/epub/docx
    expect(md).toContain('- أول بند مهم');
    expect(md).toContain('1. خطوة أولى');
    expect(md).toContain('**المشروع**');
    expect(md).toContain('*23٪*');
    expect(md).toContain('| البند | القيمة |');
    expect(md).toContain('> الجودة قبل السرعة');
    expect(md).toContain('```\nnpm run build\n```');
  });
  it('القراءة: roundtrip يحفظ البنية', () => {
    const md = encodeMd(arabicDoc());
    const doc = decodeMd(md);
    const heading = doc.blocks.find((b) => b.type === 'heading');
    expect(heading && heading.level === 1).toBe(true);
    const listItems = doc.blocks.filter((b) => b.type === 'list-item');
    expect(listItems.length).toBe(3);
    const table = doc.blocks.find((b) => b.type === 'table');
    expect(table && table.rows[0]).toEqual(['البند', 'القيمة']);
    expect(encodeMd(doc)).toBe(md); // استقرار كامل
  });
  it('الروابط والشيفرة الداخلية', () => {
    const doc = decodeMd('انظر [الدليل](https://a.b) وكذلك `ls -la` من هنا');
    const runs = doc.blocks[0].type === 'paragraph' ? doc.blocks[0].runs : [];
    expect(runs.some((r) => r.link === 'https://a.b')).toBe(true);
    expect(runs.some((r) => r.code === true && r.text === 'ls -la')).toBe(true);
  });
});

describe('HTML', () => {
  it('الكتابة: dir=rtl وlang=ar للعربي وعكسها للإنجليزي', () => {
    expect(encodeHtml(arabicDoc())).toContain('<html lang="ar" dir="rtl">');
    expect(encodeHtml({ blocks: [{ type: 'paragraph', runs: [{ text: 'Hello' }] }] })).toContain('dir="ltr"');
  });
  it('القراءة: roundtrip كامل (عناوين/قوائم/جدول/تنسيق/رابط)', () => {
    const html = encodeHtml(arabicDoc());
    const doc = decodeHtml(html);
    expect(doc.title).toBe('تقرير الربع الأول');
    const headings = doc.blocks.filter((b) => b.type === 'heading');
    expect(headings.length).toBe(1);
    const listItems = doc.blocks.filter((b) => b.type === 'list-item');
    expect(listItems.length).toBe(3);
    const table = doc.blocks.find((b) => b.type === 'table');
    expect(table && table.rows).toEqual([['البند', 'القيمة'], ['الإيراد', '120 ألف'], ['المصروف', '80 ألف']]);
    const para = doc.blocks.find((b) => b.type === 'paragraph');
    expect(para && para.runs.some((r) => r.bold && r.text === 'المشروع')).toBe(true);
    expect(listItems.some((b) => b.runs.some((r) => r.link === 'https://example.com'))).toBe(true);
    expect(encodeHtml(doc)).toBe(html); // استقرار كامل
  });
  it('يتعامل مع HTML أنماط Word (div/span) وكيانات', () => {
    const html = '<html><head><title>عنوان</title></head><body>' +
      '<div><p class=MsoNormal>نص&amp;معلومات</p>' +
      '<span style="x">تكملة</span><br><b>عريض</b></div>' +
      '<table><tr><td>أ</td><td>ب</td></tr></table></body></html>';
    const doc = decodeHtml(html);
    expect(doc.title).toBe('عنوان');
    expect(doc.blocks.some((b) => b.type === 'paragraph' && documentToPlain({ blocks: [b] }).includes('نص&معلومات'))).toBe(true);
    expect(doc.blocks.some((b) => b.type === 'paragraph' && documentToPlain({ blocks: [b] }).includes('عريض'))).toBe(true);
    expect(doc.blocks.some((b) => b.type === 'table')).toBe(true);
  });
});

describe('MHTML', () => {
  it('quoted-printable ذهاباً وإياباً بالعربية', () => {
    const qp = encodeQuotedPrintable('نص عربي with = sign\nثاني');
    expect(qp).not.toContain('عربي'.slice(0, 2));
    expect(decodeQuotedPrintable(qp)).toBe('نص عربي with = sign\nثاني');
  });
  it('roundtrip عبر الغلاف MIME', () => {
    const doc = arabicDoc();
    const mhtml = encodeMhtml(doc);
    expect(mhtml).toContain('multipart/related');
    expect(mhtml).toContain('quoted-printable');
    const back = decodeMhtml(mhtml);
    expect(back.title).toBe('تقرير الربع الأول');
    expect(back.blocks.some((b) => b.type === 'heading')).toBe(true);
    expect(back.blocks.some((b) => b.type === 'table')).toBe(true);
  });
});

describe('RTF', () => {
  it('الكتابة تحتوي \\uN لغير ASCII وrtlpar', () => {
    const rtf = encodeRtf(arabicDoc());
    expect(rtf).toContain('\\ansicpg1256');
    expect(rtf).toContain('\\rtlpar');
    expect(rtf).toContain('\\u1575?'); // أ (U+0623 = 1575)
    expect(rtf).toContain('\\outlinelevel0');
    expect(rtf).toContain('\\cellx');
  });
  it('القراءة: roundtrip عناوين وعريض وقوائم وجداول', () => {
    const doc = decodeRtf(encodeRtf(arabicDoc()));
    const heading = doc.blocks.find((b) => b.type === 'heading');
    expect(heading && documentToPlain({ blocks: [heading] }).includes('الخلاصة التنفيذية')).toBe(true);
    const listItems = doc.blocks.filter((b) => b.type === 'list-item');
    expect(listItems.length).toBeGreaterThanOrEqual(2);
    const table = doc.blocks.find((b) => b.type === 'table');
    expect(table && table.rows[0]).toEqual(['البند', 'القيمة']);
    const para = doc.blocks.find((b) => b.type === 'paragraph');
    expect(para && para.runs.some((r) => r.bold && r.text.includes('المشروع'))).toBe(true);
  });
  it('بديل cp1256 (\'hh) يفك عربياً', () => {
    // «باب» في cp1256: ب=0xC7 ا=0xC0 ب=0xC7
    const rtf = '{\\rtf1\\ansi\\ansicpg1256\\deff0\\rtlpar \\\'c8\\\'c7\\\'c8\\par}';
    const doc = decodeRtf(rtf);
    const text = documentToPlain(doc);
    expect(text).toContain('باب');
  });
  it('تخطي الوجهات {\\*\\...} و\\pntext', () => {
    const rtf = '{\\rtf1\\pard{\\*\\generator Omni}{\\pntext\\' + '95\\tab}نص\\par}';
    const doc = decodeRtf(rtf);
    const text = documentToPlain(doc);
    expect(text).toContain('نص');
    expect(text).not.toContain('Omni');
  });
});

describe('DOCX', () => {
  it('حزمة صحيحة: PK وContent_Types وstyles وعناوين', () => {
    const bytes = encodeDocx(arabicDoc());
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    const files = unzipSync(bytes);
    const types = strFromU8(files['[Content_Types].xml']);
    expect(types).toContain('wordprocessingml.document.main+xml');
    const docXml = strFromU8(files['word/document.xml']);
    expect(docXml).toContain('Heading1');
    expect(docXml).toContain('<w:bidi/>');
    const styles = strFromU8(files['word/styles.xml']);
    expect(styles).toContain('heading 1');
  });
  it('القراءة: roundtrip عناوين/عريض/جدول/قوائم', () => {
    const doc = decodeDocx(encodeDocx(arabicDoc()));
    const heading = doc.blocks.find((b) => b.type === 'heading');
    expect(heading && heading.level === 1).toBe(true);
    const para = doc.blocks.find((b) => b.type === 'paragraph');
    expect(para && para.runs.some((r) => r.bold && r.text === 'المشروع')).toBe(true);
    const table = doc.blocks.find((b) => b.type === 'table');
    expect(table && table.rows[1][0]).toBe('الإيراد');
    const lists = doc.blocks.filter((b) => b.type === 'list-item');
    expect(lists.length).toBeGreaterThanOrEqual(3);
  });
  it('روابط تشعبية مع علاقات خارجية', () => {
    const bytes = encodeDocx(arabicDoc());
    const files = unzipSync(bytes);
    const rels = strFromU8(files['word/_rels/document.xml.rels']);
    expect(rels).toContain('hyperlink');
    expect(rels).toContain('https://example.com');
    const doc = decodeDocx(bytes);
    const listItems = doc.blocks.filter((b) => b.type === 'list-item');
    expect(listItems.some((b) => b.runs.some((r) => r.link === 'https://example.com'))).toBe(true);
  });
  it('ملف تالف يرفض برسالة واضحة', () => {
    expect(() => decodeDocx(enc('not a zip'))).toThrow(/DOCX غير صالح/);
  });
});

describe('ODT', () => {
  it('mimetype أول مدخل بلا ضغط', () => {
    const bytes = encodeOdt(arabicDoc());
    const files = unzipSync(bytes);
    expect(strFromU8(files['mimetype'])).toBe('application/vnd.oasis.opendocument.text');
    // اسم mimetype أول مدخل عند الإزاحة 30 (بعد ترويسة ZIP المحلية) وبلا ضغط
    expect(dec(bytes.slice(30, 38))).toBe('mimetype');
    const method = bytes[8] | (bytes[9] << 8);
    expect(method).toBe(0);
  });
  it('القراءة: roundtrip عناوين (outline-level) وجداول وقوائم', () => {
    const doc = decodeOdt(encodeOdt(arabicDoc()));
    expect(doc.title).toBe('تقرير الربع الأول');
    const heading = doc.blocks.find((b) => b.type === 'heading');
    expect(heading && heading.level === 1).toBe(true);
    const table = doc.blocks.find((b) => b.type === 'table');
    expect(table && table.rows[2][1]).toBe('80 ألف');
    const lists = doc.blocks.filter((b) => b.type === 'list-item');
    expect(lists.length).toBeGreaterThanOrEqual(3);
    const para = doc.blocks.find((b) => b.type === 'paragraph');
    expect(para && para.runs.some((r) => r.bold && r.text === 'المشروع')).toBe(true);
  });
});

describe('EPUB', () => {
  it('القراءة: roundtrip بنفس الكتل والعنوان', () => {
    const bytes = encodeEpub(arabicDoc());
    expect(bytes[0]).toBe(0x50);
    const files = unzipSync(bytes);
    expect(strFromU8(files['mimetype'])).toBe('application/epub+zip');
    const opf = strFromU8(files['OEBPS/content.opf']);
    expect(opf).toContain('dc:title');
    expect(opf).toContain('تقرير الربع الأول');
    const doc = decodeEpub(bytes);
    expect(doc.title).toBe('تقرير الربع الأول');
    const heading = doc.blocks.find((b) => b.type === 'heading');
    expect(heading && heading.level === 1).toBe(true);
    const table = doc.blocks.find((b) => b.type === 'table');
    expect(table && table.rows[0]).toEqual(['البند', 'القيمة']);
    const lists = doc.blocks.filter((b) => b.type === 'list-item');
    expect(lists.length).toBe(3);
  });
});

describe('PDF قراءة (pdfjs في Node)', () => {
  it('استخراج نص من PDF مولّد بـ pdf-lib مع كشف عنوان أكبر', async () => {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const p1 = pdfDoc.addPage([595.28, 841.89]);
    p1.drawText('Omni Converter Report', { x: 60, y: 780, size: 24, font: bold });
    p1.drawText('Generated locally without a server.', { x: 60, y: 740, size: 12, font });
    const p2 = pdfDoc.addPage([595.28, 841.89]);
    p2.drawText('Second page text 2026', { x: 60, y: 780, size: 12, font });
    const bytes = await pdfDoc.save();

    const doc = await pdfToDocument(bytes);
    const text = documentToPlain(doc);
    expect(text).toContain('Omni Converter Report');
    expect(text).toContain('Generated locally without a server.');
    expect(text).toContain('Second page text 2026');
    const heading = doc.blocks.find((b) => b.type === 'heading');
    expect(heading).toBeDefined(); // حجم 24 أكبر من الوسيط
  });
});

describe('المحرك الموحد: مسارات كاملة', () => {
  it('docx → txt عربي، وmd → docx، وhtml → odt', async () => {
    const docxBytes = encodeDocx(arabicDoc());
    const txtOut = await documentHandler.convert([file('تقرير.docx', 'docx', docxBytes)], 'txt', {});
    expect(txtOut[0].name).toBe('تقرير.txt');
    expect(dec(txtOut[0].bytes)).toContain('الخلاصة التنفيذية');

    const mdIn = '# عنوان عربي\n\nفقرة **عريضة**\n\n- بند\n';
    const docxOut = await documentHandler.convert([file('ملاحظات.md', 'md', mdIn)], 'docx', {});
    expect(docxOut[0].name).toBe('ملاحظات.docx');
    const round = decodeDocx(docxOut[0].bytes);
    expect(documentToPlain(round)).toContain('عنوان عربي');
    expect(documentToPlain(round)).toContain('عريضة');

    const odtOut = await documentHandler.convert(
      [file('صفحة.html', 'html', enc(encodeHtml(arabicDoc())))],
      'odt',
      {},
    );
    expect(odtOut[0].name).toBe('صفحة.odt');
    const odtDoc = decodeOdt(odtOut[0].bytes);
    expect(odtDoc.blocks.some((b) => b.type === 'heading')).toBe(true);
  });

  it('epub → txt وpdf → txt وmhtml → html', async () => {
    const epubBytes = encodeEpub(arabicDoc());
    const txtOut = await documentHandler.convert([file('كتاب.epub', 'epub', epubBytes)], 'txt', {});
    expect(dec(txtOut[0].bytes)).toContain('الجودة قبل السرعة');

    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const page = pdfDoc.addPage([595.28, 841.89]);
    page.drawText('Local PDF extraction test', { x: 60, y: 780, size: 14, font });
    const pdfBytes = await pdfDoc.save();
    const pdfTxt = await documentHandler.convert([file('doc.pdf', 'pdf', pdfBytes)], 'txt', {});
    expect(dec(pdfTxt[0].bytes)).toContain('Local PDF extraction test');

    const mhtml = encodeMhtml(arabicDoc());
    const htmlOut = await documentHandler.convert([file('رسالة.mhtml', 'mhtml', enc(mhtml))], 'html', {});
    expect(dec(htmlOut[0].bytes)).toContain('dir="rtl"');
    expect(dec(htmlOut[0].bytes)).toContain('الخلاصة التنفيذية');
  });

  it('دفعية: ملفان في استدعاء واحد بترتيب محفوظ', async () => {
    const outputs = await documentHandler.convert(
      [
        file('أ.txt', 'txt', enc('نص أ\n')),
        file('ب.txt', 'txt', enc('نص ب\n')),
      ],
      'md',
      {},
    );
    expect(outputs.map((o) => o.name)).toEqual(['أ.md', 'ب.md']);
    expect(dec(outputs[1].bytes)).toContain('نص ب');
  });
});

describe('توجيه محور المستندات (المرحلة 3)', () => {
  it('8 أهداف لكل مصدر مستند بوزن 1 ومحرك موحد', () => {
    registerDocumentHandlers();
    for (const fmt of ['txt', 'md', 'html', 'mhtml', 'docx', 'rtf', 'odt', 'epub', 'pdf'] as const) {
      const targets = getAvailableTargets(fmt);
      expect(targets.length).toBe(8);
      expect(new Set(targets).size).toBe(8);
      for (const target of targets) {
        expect(findRouteFor(fmt, target)!.totalCost).toBe(1);
        expect(findRouteFor(fmt, target)!.tier).toBe('direct');
      }
    }
    expect(findRouteFor('docx', 'txt')!.steps[0].handlerId).toBe('document-hub-engine');
  });

  it('الجسور العابرة عبر PDF فُتحت تلقائياً والمحاور الأخرى محصورة', () => {
    registerDataHandlers();
    registerImageHandlers();
    registerDocumentHandlers();
    // صورة → PDF (دمج) → مستند نصي: مسار من خطوتين بجودة multi-step
    // جسر الصور→PDF بوزن 3 (من المرحلة 1) + حافة المستند 1 = 4
    const pngToTxt = findRouteFor('png', 'txt');
    expect(pngToTxt).not.toBeNull();
    expect(pngToTxt!.totalCost).toBe(4);
    expect(pngToTxt!.tier).toBe('multi-step');
    const txtToPng = findRouteFor('txt', 'png');
    expect(txtToPng).not.toBeNull();
    expect(txtToPng!.totalCost).toBe(4);
    expect(txtToPng!.steps.map((s) => s.handlerId)).toEqual(['document-hub-engine', 'pdf-rasterize-pdfjs']);
    // جداول ومستندات لا يصلان مباشرة (لا حافة مشتركة بعد)
    expect(findRouteFor('docx', 'xlsx')).toBeNull();
    expect(findRouteFor('csv', 'docx')).toBeNull();
    expect(findRouteFor('xlsx', 'pdf')).toBeNull();
    // مسارات المراحل السابقة تعمل كما هي (جسور PDF بين المحاور بوزن 3)
    expect(findRouteFor('png', 'pdf')!.totalCost).toBe(3);
    expect(findRouteFor('pdf', 'png')!.totalCost).toBe(3);
    expect(findRouteFor('csv', 'json')!.totalCost).toBe(1);
  });
});

afterEach(() => {
  resetRegistry();
});
