import { useCallback, useRef, useState } from 'react';
import type { ConversionFile } from '../../core/graph/types';
import { guessFormatFromName, type FormatMeta } from '../../core/graph/formats';

interface FileDropzoneProps {
  /** الملفات المختارة مع صيغها المكتشفة (بترتيب الاختيار/المشاركة) */
  onFiles: (files: ConversionFile[], detected: (FormatMeta | null)[]) => void;
  /** السماح باختيار عدة ملفات (لدمج الصور في PDF) */
  multiple?: boolean;
  disabled?: boolean;
}

/** منطقة اختيار الملفات: نقر أو سحب وإفلات — والمشاركة المباشرة تصل عبر useShareIntent */
export default function FileDropzone({ onFiles, multiple = false, disabled = false }: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const readPicked = useCallback(
    async (picked: FileList | File[] | null | undefined) => {
      if (!picked || picked.length === 0 || disabled) return;
      const list = Array.from(picked).slice(0, 50); // حد عملي للجوال
      const files: ConversionFile[] = [];
      const detected: (FormatMeta | null)[] = [];
      for (const pickedFile of list) {
        const bytes = new Uint8Array(await pickedFile.arrayBuffer());
        const guessed = guessFormatFromName(pickedFile.name);
        files.push({
          name: pickedFile.name,
          format: guessed ? guessed.id : 'txt',
          mime: pickedFile.type || (guessed ? guessed.mime : 'application/octet-stream'),
          bytes,
        });
        detected.push(guessed);
      }
      onFiles(files, detected);
    },
    [onFiles, disabled],
  );

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="اختيار ملف للتحويل"
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void readPicked(e.dataTransfer.files);
      }}
      className={[
        'flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-dashed px-6 py-10 text-center transition',
        dragging
          ? 'border-indigo-400 bg-indigo-500/10'
          : 'border-slate-700 bg-slate-900/60 hover:border-indigo-500/50 hover:bg-slate-900',
        disabled ? 'pointer-events-none opacity-50' : '',
      ].join(' ')}
    >
      <svg viewBox="0 0 24 24" className="h-10 w-10 text-indigo-400" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
        <path d="M12 16V4m0 0-4 4m4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M4 16v2a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <p className="text-base font-semibold">اختر {multiple ? 'الصور' : 'ملفاً'} للتحويل</p>
      <p className="text-xs text-slate-400">
        {multiple ? 'يمكن اختيار عدة صور — ستُدمج بترتيب الاختيار' : 'نقرة واحدة أو سحب وإفلات — يدعم 23 صيغة'}
      </p>
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        multiple={multiple}
        onChange={(e) => {
          void readPicked(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}
