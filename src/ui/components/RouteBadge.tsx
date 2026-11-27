import type { QualityTier } from '../../core/graph/types';

const TIER_STYLES: Record<QualityTier, { label: string; className: string }> = {
  direct: {
    label: '🟢 مباشر عالي الدقة',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  },
  'multi-step': {
    label: '🟡 متعدد الخطوات',
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  },
  ocr: {
    label: '🔵 استخراج نصي عبر OCR',
    className: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  },
};

/** شارة تصنيف الدقة لمسار التحويل */
export default function RouteBadge({ tier, className = '' }: { tier: QualityTier; className?: string }) {
  const style = TIER_STYLES[tier];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${style.className} ${className}`}
    >
      {style.label}
    </span>
  );
}
