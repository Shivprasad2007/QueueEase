import { cn, statusMeta } from '../../lib/format.js';

export default function Badge({ children, variant = 'neutral', dot = false, pulse = false, className }) {
  const variants = {
    neutral: 'border-slate-200 bg-slate-50 text-slate-600',
    blue: 'border-royal-200 bg-royal-50 text-royal-700',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    amber: 'border-amber-200 bg-amber-50 text-amber-800',
    red: 'border-red-200 bg-red-50 text-red-700',
    orange: 'border-orange-200 bg-orange-50 text-orange-700',
    navy: 'border-navy-200 bg-navy-50 text-navy-800',
  };
  const dotColors = {
    neutral: 'bg-slate-400',
    blue: 'bg-royal-500',
    green: 'bg-emerald-500',
    amber: 'bg-amber-500',
    red: 'bg-red-500',
    orange: 'bg-orange-500',
    navy: 'bg-navy-700',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold',
        variants[variant] || variants.neutral,
        className,
      )}
    >
      {dot && (
        <span
          className={cn(
            'h-1.5 w-1.5 rounded-full',
            dotColors[variant] || dotColors.neutral,
            pulse && 'animate-pulse-dot',
          )}
        />
      )}
      {children}
    </span>
  );
}

export function StatusBadge({ status, pulse = false, className }) {
  const meta = statusMeta(status);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold',
        meta.badge,
        className,
      )}
    >
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          meta.dot,
          (pulse || status === 'CALLED') && 'animate-pulse-dot',
        )}
      />
      {meta.label}
    </span>
  );
}
