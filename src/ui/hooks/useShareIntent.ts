import { useEffect } from 'react';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import type { ConversionFile, FormatId } from '../../core/graph/types';
import { guessFormatFromName } from '../../core/graph/formats';

/** ملف قادم من قائمة المشاركة في أندرويد (بعد نسخه إلى كاش التطبيق) */
export interface SharedFileInfo {
  name: string;
  path: string;
  mime: string;
}

interface ShareIntentPayload {
  files: SharedFileInfo[];
}

interface ShareIntentPluginInterface {
  getInitialShare(): Promise<ShareIntentPayload | undefined>;
  addListener(
    eventName: 'shareReceived',
    listener: (payload: ShareIntentPayload) => void,
  ): Promise<PluginListenerHandle>;
}

const ShareIntent = registerPlugin<ShareIntentPluginInterface>('ShareIntent');

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function toConversionFile(info: SharedFileInfo): Promise<ConversionFile | null> {
  try {
    const { data } = await Filesystem.readFile({
      path: info.path,
      directory: Directory.Cache,
    });
    // أندرويد يعيد Base64 نصياً؛ تنفيذ الويب يعيد Blob — ندعم الاثنين
    const bytes: Uint8Array =
      typeof data === 'string'
        ? base64ToBytes(data)
        : new Uint8Array(await (data as Blob).arrayBuffer());
    const guessed = guessFormatFromName(info.name);
    return {
      name: info.name,
      format: guessed ? guessed.id : 'txt',
      mime: info.mime || (guessed ? guessed.mime : 'application/octet-stream'),
      bytes,
    };
  } catch (e) {
    console.error('تعذر قراءة الملف المشترك:', info.name, e);
    return null;
  }
}

/**
 * استقبال الملفات من قائمة المشاركة في أندرويد (Share Intent):
 * - عند الإقلاع عبر مشاركة: يجلب الملف المعلّق من الإضافة الأصلية ShareIntentPlugin
 * - أثناء عمل التطبيق: يستمع لأحداث shareReceived من الإضافة
 */
export function useShareIntent(
  onFiles: (files: ConversionFile[], detectedIds: (FormatId | null)[]) => void,
): void {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    const handles: PluginListenerHandle[] = [];

    const ingest = async (files: SharedFileInfo[]): Promise<void> => {
      if (!active || files.length === 0) return;
      const converted: ConversionFile[] = [];
      const detected: (FormatId | null)[] = [];
      for (const info of files) {
        const file = await toConversionFile(info);
        if (file) {
          converted.push(file);
          detected.push(guessFormatFromName(info.name)?.id ?? null);
        }
      }
      if (converted.length > 0) onFiles(converted, detected);
    };

    (async () => {
      try {
        // ملف وصل عند إقلاع التطبيق عبر المشاركة (قبل جهوز واجهة JS)
        const initial = await ShareIntent.getInitialShare();
        if (initial?.files?.length) await ingest(initial.files);
      } catch (e) {
        console.error('getInitialShare فشل:', e);
      }
      const handle = await ShareIntent.addListener('shareReceived', (payload) => {
        void ingest(payload.files ?? []);
      });
      if (active) handles.push(handle);
      else await handle.remove();
    })();

    return () => {
      active = false;
      for (const h of handles) void h.remove();
    };
    // onFiles يجب أن يكون ثابتاً (useCallback) لدى المستدعي
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
