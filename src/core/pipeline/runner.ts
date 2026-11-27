/**
 * تنفيذ خطوات المسار بالتسلسل مع إدارة التقدم والإلغاء والتهيئة الكسولة — المرحلة 0
 * الملفات الوسيطة تمر في الذاكرة؛ إدارة كاش Filesystem تُضاف في المرحلة 4 (cacheManager).
 */
import type {
  ConversionFile,
  ConversionProgress,
  ConversionRoute,
  FormatId,
} from '../graph/types';
import type { FormatHandler } from '../graph/types';
import { getConverter } from '../graph/registry';
import { extensionFor, baseName } from '../graph/formats';

/** خطأ إلغاء العملية بواسطة المستخدم */
export class ConversionAbortedError extends Error {
  constructor() {
    super('أُلغيت عملية التحويل');
    this.name = 'ConversionAbortedError';
  }
}

/** خطأ عام داخل خط أنابيب التحويل */
export class ConversionPipelineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConversionPipelineError';
  }
}

export interface RunOptions {
  options?: Record<string, unknown>;
  onProgress?: (progress: ConversionProgress) => void;
  signal?: AbortSignal;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new ConversionAbortedError();
}

/** تهيئة كسولة على مستوى التطبيق: يُحمّل WASM الخاص بكل محوّل مرة واحدة فقط */
const lazyInitialized = new WeakSet<FormatHandler>();

/** إعادة تسمية ملف ناتج بامتدادة الصيغة الهدف مع الحفاظ على الاسم الأساسي */
export function renameForFormat(file: ConversionFile, target: FormatId): ConversionFile {
  const ext = extensionFor(target);
  const base = baseName(file.name);
  return file.name.toLowerCase().endsWith(`.${ext}`)
    ? file
    : { ...file, name: `${base}.${ext}`, format: target };
}

/**
 * تنفيذ مسار تحويل كامل خطوة بخطوة:
 * 1) تهيئة كسولة لكل محوّل مشارك مرة واحدة (init)
 * 2) تمرير مخرجات كل خطوة كمدخلات للخطوة التالية
 * 3) ربط تقدم كل خطوة بنسبة إجمالية (stepIndex / totalSteps)
 */
export async function runConversion(
  inputs: ConversionFile[],
  route: ConversionRoute,
  opts: RunOptions = {},
): Promise<ConversionFile[]> {
  const steps = route.steps;
  if (steps.length === 0) {
    throw new ConversionPipelineError('المسار المحدد لا يحتوي على أي خطوة تحويل');
  }
  if (inputs.length === 0) {
    throw new ConversionPipelineError('لا توجد ملفات مدخلة للتحويل');
  }
  const totalSteps = steps.length;
  const { onProgress, signal, options } = opts;
  let current: ConversionFile[] = inputs;

  onProgress?.({
    percent: 0,
    stage: 'بدء التحويل',
    stepIndex: 0,
    totalSteps,
  });

  for (let i = 0; i < totalSteps; i++) {
    throwIfAborted(signal);
    const step = steps[i];
    const handler = getConverter(step.handlerId);
    if (!handler) {
      throw new ConversionPipelineError(`المحوّل «${step.handlerId}» غير مسجّل — تحقّق من التسجيل`);
    }

    // تهيئة كسولة (تحميل WASM عند الحاجة فقط — مرة واحدة لكل نسخة محوّل)
    if (handler.init && !lazyInitialized.has(handler)) {
      await handler.init();
      lazyInitialized.add(handler);
    }
    throwIfAborted(signal);

    const stepBase = (i / totalSteps) * 100;
    const stepWeight = 100 / totalSteps;
    const onStepProgress = (p: ConversionProgress): void => {
      const inner = Math.min(Math.max(p.percent, 0), 100);
      onProgress?.({
        percent: Math.min(100, stepBase + (inner / 100) * stepWeight),
        stage: p.stage || `الخطوة ${i + 1}/${totalSteps}: ${step.from} → ${step.to}`,
        stepIndex: i + 1,
        totalSteps,
      });
    };

    const stepOutputs = await handler.convert(
      current,
      step.to,
      options,
      onStepProgress,
      signal,
    );
    throwIfAborted(signal);

    if (!Array.isArray(stepOutputs) || stepOutputs.length === 0) {
      throw new ConversionPipelineError(
        `المحوّل «${handler.id}» لم يُنتج أي ملف في الخطوة ${i + 1}`,
      );
    }
    for (const out of stepOutputs) {
      if (out.format !== step.to) {
        throw new ConversionPipelineError(
          `المحوّل «${handler.id}» أعاد صيغة «${out.format}» بدلاً من «${step.to}» المتفق عليها في المسار`,
        );
      }
    }
    // إعادة تسمية النواتج بامتدادة الهدف لضمان اتساق الأسماء عبر الخطوات
    current = stepOutputs.map((out) => renameForFormat(out, step.to));
  }

  onProgress?.({
    percent: 100,
    stage: 'اكتمل التحويل',
    stepIndex: totalSteps,
    totalSteps,
  });
  return current;
}
