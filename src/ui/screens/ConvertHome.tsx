import { useCallback, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import type { ConversionFile, FormatId } from '../../core/graph/types';
import { FORMATS, bytesToSizeLabel, getFormat, type FormatMeta } from '../../core/graph/formats';
import { analyzeBytes } from '../../core/rtl/arabicDetector';
import FileDropzone from '../components/FileDropzone';
import FormatGrid from '../components/FormatGrid';
import RouteBadge from '../components/RouteBadge';
import ProgressCard from '../components/ProgressCard';
import { useConverter } from '../hooks/useConverter';
import { useShareIntent } from '../hooks/useShareIntent';

const PHASE_ROADMAP = [
  { title: 'المرحلة 0', desc: 'النواة الآلية + Share Intent + بناء APK تلقائي', done: true },
  { title: 'المرحلة 1', desc: 'الصور والمتجهات: JPG · PNG · WebP · BMP · GIF · TIFF · SVG ودمج الصور في PDF والمشاركة الأصلية', done: true },
  { title: 'المرحلة 2', desc: 'الجداول والبيانات: XLSX · ODS · CSV · JSON · XML مع خيار فاصل CSV', done: true },
  { title: 'المرحلة 3', desc: 'المستندات والجسر العربي: DOCX · RTF · ODT · EPUB · MD · HTML · MHTML · TXT · PDF', done: true },
  { title: 'المرحلة 4 (الحالية)', desc: 'الشرائح: PPTX · ODP + الشبكة الكاملة بين المحاور — كل زوج من الصيغ الـ 23 له مسار', done: true },
  { title: 'المرحلة 5', desc: 'OCR + الطابور الدفعي + Release APK موقّع' },
];

/** الصيغ التي تتأثر بجودة الضبط (canvas quality) */
const QUALITY_TARGETS: ReadonlySet<FormatId> = new Set(['jpg', 'webp', 'pdf']);
/** الصيغ التي يدعم فيها تصغير الأبعاد قبل الترميز */
const RESIZE_TARGETS: ReadonlySet<FormatId> = new Set(['jpg', 'png', 'webp', 'bmp', 'gif', 'tiff', 'pdf']);

/** خيارات فاصل CSV المرئية */
const CSV_DELIMITERS: { value: string; label: string }[] = [
  { value: ',', label: 'فاصلة ( , ) — الأكثر شيوعاً' },
  { value: ';', label: 'فاصلة منقوطة ( ; ) — Excel الأوروبي' },
  { value: '\t', label: 'جدولة (Tab) — للصق في الجداول' },
];

/** الشاشة الرئيسية: اختيار ملفات → صيغة هدف → خيارات → مخطط المسار → تحويل → مشاركة */
export default function ConvertHome() {
  const conv = useConverter();
  const [sourcePickerOpen, setSourcePickerOpen] = useState(false);

  const handleFilesFromShare = useCallback(
    (files: ConversionFile[], detectedIds: (FormatId | null)[]) => {
      conv.receiveFiles(files, detectedIds);
    },
    [conv],
  );
  useShareIntent(handleFilesFromShare);

  const first = conv.firstFile;
  const info = first && conv.files.length === 1 ? analyzeBytes(first.bytes) : null;
  const sourceMeta: FormatMeta | null = conv.source ? getFormat(conv.source) : null;
  const ocrLocked = conv.route?.tier === 'ocr';
  const canConvert = conv.phase === 'ready' && conv.route !== null && !ocrLocked;
  const showQuality = conv.target != null && QUALITY_TARGETS.has(conv.target);
  const showResize = conv.target != null && RESIZE_TARGETS.has(conv.target);
  const showCsvOptions = conv.target === 'csv';
  const totalIn = conv.files.reduce((sum, f) => sum + f.bytes.length, 0);
  const totalOut = conv.outputs.reduce((sum, f) => sum + f.bytes.length, 0);

  return (
    <div className="flex flex-col gap-5">
      {/* الترويسة */}
      <header className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-fuchsia-500 shadow-glow">
          <svg viewBox="0 0 24 24" className="h-6 w-6 text-white" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M4 8h13m0 0-3.5-3.5M17 8l-3.5 3.5M20 16H7m0 0 3.5-3.5M7 16l3.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <div className="flex-1">
          <h1 className="text-xl font-extrabold leading-tight">أومني كونفرتر</h1>
          <p className="text-xs text-slate-400">تحويل 23 صيغة All-to-All — يعمل على هاتفك دون إنترنت</p>
        </div>
        <span className="rounded-full border border-amber-500/50 bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-300">
          المرحلة 4
        </span>
      </header>

      {Capacitor.isNativePlatform() && conv.phase === 'idle' && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          💡 شارك أي ملف من واتساب أو مدير الملفات عبر «مشاركة ← أومني كونفرتر» ليصل إلى هنا مباشرة
        </div>
      )}

      {/* اختيار الملفات / بطاقة المصدر */}
      {conv.files.length === 0 ? (
        <FileDropzone
          onFiles={(picked, metas) => conv.receiveFiles(picked, metas.map((m) => (m ? m.id : null)))}
          multiple
          disabled={conv.busy}
        />
      ) : (
        <section className="rounded-2xl border border-slate-700 bg-slate-900/70 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold" title={first?.name}>
                {first?.name}
                {conv.files.length > 1 && (
                  <span className="ml-2 rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-300">
                    +{conv.files.length - 1} ملفات أخرى
                  </span>
                )}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="rounded-full bg-slate-800 px-2 py-0.5 font-bold text-indigo-300">
                  {sourceMeta ? sourceMeta.id.toUpperCase() : '؟'}
                </span>
                <span>{sourceMeta?.label ?? 'صيغة غير معروفة'}</span>
                <span>· {bytesToSizeLabel(totalIn)}</span>
                {info && (
                  <span className="rounded-full bg-slate-800 px-2 py-0.5">
                    {info.direction === 'rtl' ? 'نص عربي (RTL)' : 'نص لاتيني'}
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={conv.reset}
              disabled={conv.busy}
              className="rounded-xl border border-slate-600 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 disabled:opacity-40"
            >
              تغيير
            </button>
          </div>

          {!conv.detected && !sourcePickerOpen && (
            <button
              type="button"
              onClick={() => setSourcePickerOpen(true)}
              className="mt-3 w-full rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300"
            >
              ⚠️ الامتدادة غير معروفة — اختر صيغة المصدر يدوياً
            </button>
          )}

          {sourcePickerOpen && (
            <div className="mt-3">
              <label className="mb-1 block text-xs font-semibold text-slate-300">صيغة المصدر:</label>
              <select
                value={conv.source ?? ''}
                onChange={(e) => conv.selectSource((e.target.value || null) as FormatId | null)}
                className="w-full rounded-xl border border-slate-600 bg-slate-800 px-3 py-2 text-sm"
              >
                <option value="" disabled>اختر الصيغة…</option>
                {FORMATS.map((f) => (
                  <option key={f.id} value={f.id}>{f.id.toUpperCase()} — {f.label}</option>
                ))}
              </select>
            </div>
          )}
        </section>
      )}

      {/* اختيار الصيغة الهدف */}
      {conv.source && (
        <section>
          <h2 className="mb-2 text-sm font-bold text-slate-200">اختر صيغة الهدف</h2>
          <FormatGrid
            source={conv.source}
            targets={conv.targets}
            tierByTarget={conv.tierByTarget}
            selected={conv.target}
            onSelect={conv.selectTarget}
            disabled={conv.busy}
          />
          {conv.targets.length === 0 && (
            <p className="mt-2 rounded-xl bg-slate-900/70 px-3 py-2 text-xs text-slate-400">
              لا توجد محوّلات مفعّلة لهذه الصيغة بعد — الصيغ تُفعّل تدريجياً في المراحل 2-5 (انظر خريطة الطريق أدناه)
            </p>
          )}
        </section>
      )}

      {/* خيارات التحويل */}
      {(showQuality || showResize || showCsvOptions) && (
        <section className="rounded-2xl border border-slate-700 bg-slate-900/70 p-4">
          <h2 className="mb-3 text-sm font-bold text-slate-200">خيارات التحويل</h2>
          {showCsvOptions && (
            <div className={showQuality || showResize ? 'mb-3' : ''}>
              <label className="mb-1 block text-xs font-semibold text-slate-300">فاصل CSV في الملف الناتج</label>
              <select
                value={conv.options.delimiter ?? ','}
                onChange={(e) => conv.setConvertOptions({ delimiter: e.target.value })}
                className="w-full rounded-xl border border-slate-600 bg-slate-800 px-3 py-2 text-sm"
                disabled={conv.busy}
              >
                {CSV_DELIMITERS.map((d) => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>
            </div>
          )}
          {showQuality && (
            <div className="mb-3">
              <label className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-300">
                <span>جودة الضغط</span>
                <span className="tabular-nums font-bold text-indigo-300">{conv.options.quality}٪</span>
              </label>
              <input
                type="range"
                min={30}
                max={100}
                step={1}
                value={conv.options.quality}
                onChange={(e) => conv.setConvertOptions({ quality: Number(e.target.value) })}
                className="w-full accent-indigo-500"
                disabled={conv.busy}
              />
            </div>
          )}
          {showResize && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                أقصى بعد بالبكسل (اختياري — للحفاظ على الحجم الأصلي اتركه فارغاً)
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={16}
                placeholder="مثال: 1920"
                value={conv.options.maxDim ?? ''}
                onChange={(e) => conv.setConvertOptions({ maxDim: e.target.value ? Number(e.target.value) : undefined })}
                className="w-full rounded-xl border border-slate-600 bg-slate-800 px-3 py-2 text-sm"
                disabled={conv.busy}
              />
            </div>
          )}
        </section>
      )}

      {/* مخطط خطوات المسار */}
      {conv.route && conv.target && conv.source && (
        <section className="rounded-2xl border border-slate-700 bg-slate-900/70 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <RouteBadge tier={conv.route.tier} />
            <span className="text-[11px] text-slate-400">
              {conv.route.steps.length === 1 ? 'خطوة واحدة' : `${conv.route.steps.length} خطوات`} · وزن المسار {conv.route.totalCost}
            </span>
          </div>
          {ocrLocked && (
            <p className="mb-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
              🔵 هذا المسار يعتمد على OCR — تُفعّل حزمة OCR العربية في المرحلة 5
            </p>
          )}
          <ol className="space-y-2">
            {conv.route.steps.map((step, i) => (
              <li key={`${step.handlerId}-${i}`} className="flex items-center gap-2 text-sm">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[11px] font-bold text-slate-300">
                  {i + 1}
                </span>
                <span dir="ltr" className="rounded-lg bg-slate-800 px-2 py-1 font-mono text-xs">
                  {step.from.toUpperCase()} → {step.to.toUpperCase()}
                </span>
                <span className="truncate text-[11px] text-slate-500" dir="ltr" title={step.handlerId}>
                  {step.handlerId}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* زر التحويل / التقدم */}
      {conv.source && conv.target && !conv.busy && (
        <button
          type="button"
          onClick={() => void conv.start()}
          disabled={!canConvert}
          className={[
            'w-full rounded-2xl py-3.5 text-base font-bold transition',
            canConvert
              ? 'bg-gradient-to-l from-indigo-500 to-fuchsia-500 text-white shadow-glow hover:opacity-90'
              : 'cursor-not-allowed bg-slate-800 text-slate-500',
          ].join(' ')}
        >
          {ocrLocked
            ? 'يتطلب OCR — متاح في المرحلة 5'
            : conv.files.length > 1
              ? `ابدأ التحويل (${conv.files.length} ملفات)`
              : 'ابدأ التحويل'}
        </button>
      )}

      {conv.busy && conv.progress && (
        <ProgressCard progress={conv.progress} onCancel={conv.cancel} />
      )}

      {conv.error && (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          ❌ فشل التحويل: {conv.error}
        </div>
      )}
      {conv.notice && (
        <div className="rounded-2xl border border-slate-600 bg-slate-800/60 px-4 py-3 text-sm text-slate-300">
          ℹ️ {conv.notice}
        </div>
      )}

      {/* النتائج */}
      {conv.outputs.length > 0 && (
        <section className="rounded-2xl border border-emerald-500/40 bg-emerald-500/5 p-4">
          <h2 className="mb-3 text-sm font-bold text-emerald-300">
            ✅ تم التحويل بنجاح ({conv.outputs.length} {conv.outputs.length === 1 ? 'ملف' : 'ملفات'} · {bytesToSizeLabel(totalOut)})
          </h2>
          <ul className="space-y-2">
            {conv.outputs.slice(0, 8).map((out) => (
              <li key={out.name} className="flex items-center justify-between gap-2 rounded-xl bg-slate-900/70 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold" title={out.name}>{out.name}</p>
                  <p className="text-[11px] text-slate-400">{bytesToSizeLabel(out.bytes.length)}</p>
                </div>
                <a
                  href={URL.createObjectURL(new Blob([out.bytes as BlobPart], { type: out.mime }))}
                  download={out.name}
                  className="shrink-0 rounded-lg border border-emerald-500/50 px-3 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/15"
                >
                  تنزيل
                </a>
              </li>
            ))}
          </ul>
          {conv.outputs.length > 8 && (
            <p className="mt-2 text-[11px] text-slate-400">+{conv.outputs.length - 8} ملفات أخرى — شارِها جميعاً من الزر أدناه</p>
          )}
          {conv.native && (
            <button
              type="button"
              onClick={() => void conv.shareOutputs(conv.outputs)}
              className="mt-3 w-full rounded-xl border border-indigo-500/50 bg-indigo-500/10 py-2.5 text-sm font-bold text-indigo-300 transition hover:bg-indigo-500/20"
            >
              📤 مشاركة / حفظ في الجهاز ({conv.outputs.length})
            </button>
          )}
          <p className="mt-3 text-[11px] text-slate-500">
            {conv.native
              ? 'زر المشاركة يحفظ النواتج في الكاش ثم يفتح شريط مشاركة النظام لحفظها في التنزيلات أو إرسالها لأي تطبيق'
              : 'على التطبيق المثبت يظهر زر «مشاركة / حفظ في الجهاز» عبر شريط المشاركة الأصلي'}
          </p>
        </section>
      )}

      {/* خريطة الطريق */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
        <h2 className="mb-3 text-sm font-bold text-slate-300">خريطة الطريق — 6 مراحل</h2>
        <ol className="space-y-2.5">
          {PHASE_ROADMAP.map((p) => (
            <li key={p.title} className="flex gap-3 text-xs">
              <span
                className={[
                  'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                  p.done ? 'bg-emerald-500 text-white' : 'bg-slate-800 text-slate-400',
                ].join(' ')}
              >
                {p.done ? '✓' : '…'}
              </span>
              <div>
                <p className={p.done ? 'font-bold text-emerald-300' : 'font-bold text-slate-300'}>{p.title}</p>
                <p className="text-slate-400">{p.desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
