import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { Filesystem, Directory } from '@capacitor/filesystem';
import type {
  ConversionFile,
  ConversionProgress,
  ConversionRoute,
  FormatId,
} from '../../core/graph/types';
import {
  findRouteFor,
  getAvailableTargets,
  getRouteTier,
  getRegistryVersion,
  subscribeRegistry,
} from '../../core/graph/registry';
import { runConversion, ConversionAbortedError } from '../../core/pipeline/runner';

export type ConverterPhase = 'idle' | 'ready' | 'converting' | 'done' | 'error';

/** خيارات التحويل القابلة للضبط من الواجهة (المرحلتان 1-2) */
export interface ConvertOptions {
  quality: number;
  maxDim?: number;
  /** فاصل CSV المختار من الواجهة (الافتراضي فاصلة عادية) */
  delimiter?: string;
}

/** متفاعل السجل: يعيد إعادة الرسم عند تسجيل أي محوّل جديد */
function useRegistryVersion(): number {
  const [version, setVersion] = useState(getRegistryVersion());
  useEffect(() => subscribeRegistry(() => setVersion(getRegistryVersion())), []);
  return version;
}

export function useConverter() {
  const version = useRegistryVersion();
  const [files, setFiles] = useState<ConversionFile[]>([]);
  const [detected, setDetected] = useState<FormatId | null>(null);
  const [manualSource, setManualSource] = useState<FormatId | null>(null);
  const [target, setTarget] = useState<FormatId | null>(null);
  const [options, setOptions] = useState<ConvertOptions>({ quality: 90 });
  const [outputs, setOutputs] = useState<ConversionFile[]>([]);
  const [progress, setProgress] = useState<ConversionProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [phase, setPhase] = useState<ConverterPhase>('idle');
  const abortRef = useRef<AbortController | null>(null);

  const source = manualSource ?? detected;
  const firstFile = files.length > 0 ? files[0] : null;

  /** استقبال ملف أو عدة ملفات (المشاركة المتعددة والدمج في PDF) */
  const receiveFiles = useCallback(
    (picked: ConversionFile[], detectedIds: (FormatId | null)[]) => {
      abortRef.current?.abort();
      setFiles(picked);
      setDetected(detectedIds[0] ?? null);
      setManualSource(null);
      setTarget(null);
      setOutputs([]);
      setProgress(null);
      setError(null);
      setNotice(null);
      setPhase('ready');
    },
    [],
  );

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setFiles([]);
    setDetected(null);
    setManualSource(null);
    setTarget(null);
    setOutputs([]);
    setProgress(null);
    setError(null);
    setNotice(null);
    setPhase('idle');
  }, []);

  const selectSource = useCallback((fmt: FormatId | null) => {
    setManualSource(fmt);
    setTarget(null);
    setError(null);
    setNotice(null);
  }, []);

  const selectTarget = useCallback((fmt: FormatId | null) => {
    setTarget(fmt);
    setError(null);
    setNotice(null);
    setOutputs([]);
    setPhase((p) => (p === 'done' ? 'ready' : p));
  }, []);

  const setConvertOptions = useCallback((opts: Partial<ConvertOptions>) => {
    setOptions((prev) => ({ ...prev, ...opts }));
  }, []);

  /** الأهداف المتاحة للمصدر الحالي (تتحدث آلياً مع السجل) */
  const targets = useMemo<readonly FormatId[]>(
    () => (source ? getAvailableTargets(source) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [source, version],
  );

  const tierByTarget = useMemo(() => {
    const map: Partial<Record<FormatId, 'direct' | 'multi-step' | 'ocr'>> = {};
    if (source) {
      for (const t of targets) {
        const tier = getRouteTier(source, t);
        if (tier) map[t] = tier;
      }
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, targets, version]);

  const route = useMemo<ConversionRoute | null>(() => {
    if (!source || !target) return null;
    // أولاً: مسار بلا OCR؛ إن لم يوجد اسمح بحواف OCR (مع تنبيه في الواجهة)
    return findRouteFor(source, target, { allowOcr: false })
      ?? findRouteFor(source, target, { allowOcr: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, target, version]);

  const start = useCallback(async () => {
    if (files.length === 0 || !source || !route) return;
    // OCR غير مفعّل بعد — يأتي في المرحلة 5
    if (route.tier === 'ocr') {
      setNotice('هذا المسار يتطلب OCR — يُفعّل في المرحلة 5');
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase('converting');
    setProgress({ percent: 0, stage: 'تحضير المحركات…' });
    setError(null);
    setNotice(null);
    setOutputs([]);
    try {
      const result = await runConversion(files, route, {
        options: { quality: options.quality, maxDim: options.maxDim },
        onProgress: setProgress,
        signal: controller.signal,
      });
      setOutputs(result);
      setPhase('done');
    } catch (e) {
      if (e instanceof ConversionAbortedError) {
        setPhase('ready');
        setProgress(null);
        setNotice('أُلغيت عملية التحويل');
        return;
      }
      setError(e instanceof Error ? e.message : String(e));
      setPhase('error');
    } finally {
      abortRef.current = null;
    }
  }, [files, source, route, options]);

  const cancel = useCallback(() => abortRef.current?.abort(), []);

  /** مشاركة/حفظ النواتج أصلياً على أندرويد (تكتب إلى الكاش ثم Share sheet) */
  const shareOutputs = useCallback(async (toShare: ConversionFile[]): Promise<void> => {
    if (!Capacitor.isNativePlatform()) {
      setNotice('المشاركة الأصلية تعمل على التطبيق المثبت — على المتصفح استخدم زر التنزيل');
      return;
    }
    try {
      const uris: string[] = [];
      for (const out of toShare) {
        const written = await Filesystem.writeFile({
          path: out.name,
          data: bytesToBase64(out.bytes),
          directory: Directory.Cache,
          recursive: true,
        });
        const { uri } = await Filesystem.getUri({ path: out.name, directory: Directory.Cache });
        uris.push(uri);
        void written;
      }
      await Share.share({
        title: `مشاركة ${uris.length} ${uris.length === 1 ? 'ملف' : 'ملفات'}`,
        files: uris,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!/cancel/i.test(msg)) setError(`تعذر المشاركة: ${msg}`);
    }
  }, []);

  return {
    files,
    firstFile,
    detected,
    source,
    manualSource,
    target,
    route,
    targets,
    tierByTarget,
    options,
    outputs,
    progress,
    error,
    notice,
    phase,
    busy: phase === 'converting',
    native: Capacitor.isNativePlatform(),
    receiveFiles,
    selectSource,
    selectTarget,
    setConvertOptions,
    start,
    cancel,
    reset,
    shareOutputs,
  };
}

/** ترميز بايتات إلى Base64 للكتابة عبر Filesystem */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export type ConverterController = ReturnType<typeof useConverter>;
