import type { ConversionProgress } from '../../core/graph/types';

interface ProgressCardProps {
  progress: ConversionProgress;
  onCancel: () => void;
}

/** بطاقة تقدم التحويل مع زر الإلغاء */
export default function ProgressCard({ progress, onCancel }: ProgressCardProps) {
  const percent = Math.round(progress.percent);
  return (
    <div className="rounded-2xl border border-indigo-500/30 bg-slate-900/80 p-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-sm font-semibold text-indigo-200">{progress.stage}</span>
        <span className="tabular-nums text-sm font-bold text-indigo-400">{percent}٪</span>
      </div>
      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full bg-gradient-to-l from-indigo-500 to-fuchsia-500 transition-all duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>
      {progress.stepIndex !== undefined && progress.totalSteps !== undefined && (
        <p className="mt-2 text-xs text-slate-400">
          الخطوة {progress.stepIndex} من {progress.totalSteps}
        </p>
      )}
      <button
        type="button"
        onClick={onCancel}
        className="mt-3 w-full rounded-xl border border-red-500/40 bg-red-500/10 py-2 text-sm font-semibold text-red-300 transition hover:bg-red-500/20"
      >
        إلغاء التحويل
      </button>
    </div>
  );
}
