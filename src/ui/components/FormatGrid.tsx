import type { FormatId, QualityTier } from '../../core/graph/types';
import { FORMATS } from '../../core/graph/formats';

interface FormatGridProps {
  source: FormatId;
  /** الصيغ الهدف المتاحة فعلياً (من CONVERSION_MAP) */
  targets: readonly FormatId[];
  tierByTarget: Partial<Record<FormatId, QualityTier>>;
  selected: FormatId | null;
  onSelect: (target: FormatId | null) => void;
  disabled?: boolean;
}

const TIER_DOT: Record<QualityTier, string> = {
  direct: 'bg-emerald-400',
  'multi-step': 'bg-amber-400',
  ocr: 'bg-sky-400',
};

/** شبكة الصيغ الهدف الـ23: المفعّلة ملوّنة بشارة جودتها، والباقي «قريباً» */
export default function FormatGrid({
  source,
  targets,
  tierByTarget,
  selected,
  onSelect,
  disabled = false,
}: FormatGridProps) {
  const available = new Set(targets);
  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6" role="listbox" aria-label="الصيغة الهدف">
      {FORMATS.map((meta) => {
        if (meta.id === source) return null;
        const isEnabled = available.has(meta.id) && !disabled;
        const isSelected = selected === meta.id;
        const tier = tierByTarget[meta.id];
        return (
          <button
            key={meta.id}
            type="button"
            role="option"
            aria-selected={isSelected}
            title={isEnabled ? meta.label : `${meta.label} — متاح في مرحلة قادمة`}
            disabled={!isEnabled}
            onClick={() => onSelect(isSelected ? null : meta.id)}
            className={[
              'flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-center transition',
              isSelected
                ? 'border-indigo-400 bg-indigo-500/20 shadow-glow'
                : isEnabled
                  ? 'border-slate-700 bg-slate-900 hover:border-indigo-500/60 hover:bg-slate-800'
                  : 'cursor-not-allowed border-slate-800/70 bg-slate-900/40 opacity-45',
            ].join(' ')}
          >
            <span className="text-sm font-bold tracking-wide">{meta.id.toUpperCase()}</span>
            <span className="truncate text-[10px] text-slate-400" title={meta.label}>
              {meta.label}
            </span>
            {isEnabled && tier && (
              <span className={`h-1.5 w-1.5 rounded-full ${TIER_DOT[tier]}`} aria-hidden />
            )}
          </button>
        );
      })}
    </div>
  );
}
