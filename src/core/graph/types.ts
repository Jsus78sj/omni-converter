/**
 * العقود البرمجية الموحّدة (Core Contracts) — المرحلة 0
 * هذا العقد إلزامي لجميع المحوّلات والجسور اللاحقة في المراحل 1-5.
 */

/** الصيغ الـ 23 المدعومة في المشروع */
export type FormatId =
  | 'pdf'
  | 'jpg' | 'png' | 'webp' | 'bmp' | 'gif' | 'tiff' | 'svg'
  | 'txt' | 'md' | 'html' | 'mhtml' | 'csv' | 'json' | 'xml'
  | 'docx' | 'rtf' | 'odt' | 'xlsx' | 'ods' | 'pptx' | 'odp' | 'epub';

/** فئة جودة المسار المعروضة للمستخدم بشارة ملوّنة */
export type QualityTier = 'direct' | 'multi-step' | 'ocr';

/** ملف داخل خط أنابيب التحويل (بايت خام + وصف) */
export interface ConversionFile {
  name: string;
  format: FormatId;
  mime: string;
  bytes: Uint8Array;
}

/** تقدم تنفيذ خطوات التحويل */
export interface ConversionProgress {
  percent: number;
  stage: string;
  stepIndex?: number;
  totalSteps?: number;
}

/**
 * المحوّل الموحّد: أي محرك جديد يُسجَّل في CONVERTER_REGISTRY
 * فيُفتح تلقائياً على كامل الرسم البياني دون كتابة مسارات يدوية.
 * cost: 1 = مباشر داخل نفس المحور، 3 = جسر بين محورين،
 *       5 = تصيير بصري متعدد الخطوات، 10 = حافة OCR.
 */
export interface FormatHandler {
  id: string;
  cost: number;
  tier: QualityTier;
  from: FormatId[];
  to: FormatId[];
  supportsBatch?: boolean;
  requiresOcr?: boolean;
  init?: () => Promise<void>; // تحميل WASM كسول (Lazy Init)
  convert: (
    inputs: ConversionFile[],
    target: FormatId,
    options?: Record<string, unknown>,
    onProgress?: (progress: ConversionProgress) => void,
    signal?: AbortSignal
  ) => Promise<ConversionFile[]>;
}

/** حافة واحدة في الرسم البياني: زوج (من → إلى) عبر محوّل معيّن */
export interface ConversionEdge {
  from: FormatId;
  to: FormatId;
  handlerId: string;
  cost: number;
  tier: QualityTier;
  requiresOcr: boolean;
}

/** خطوة واحدة داخل مسار تحويل متعدد الخطوات */
export interface RouteStep {
  from: FormatId;
  to: FormatId;
  handlerId: string;
  cost: number;
  tier: QualityTier;
}

/** المسار الأمثل الناتج عن خوارزمية Dijkstra */
export interface ConversionRoute {
  steps: RouteStep[];
  totalCost: number;
  tier: QualityTier;
}

/** خيارات إيجاد المسار */
export interface RouteSearchOptions {
  /** السماح بالمرور عبر حواف OCR (الافتراضي: true) */
  allowOcr?: boolean;
}
