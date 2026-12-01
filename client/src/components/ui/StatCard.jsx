import { cn } from '../../lib/format.js';

export default function StatCard({
  label,
  value,
  helper,
  icon: Icon,
  trend,
  tone = 'royal',
  className,
  loading = false,
}) {
  const tones = {
    royal: 'bg-royal-50 text-royal-700',
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    navy: 'bg-navy-50 text-navy-800',
    red: 'bg-red-50 text-red-700',
    slate: 'bg-slate-100 text-slate-600',
  };

  return (
    <div className={cn('card p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12px] font-semibold uppercase tracking-[0.07em] text-ink-soft">{label}</p>
        {Icon && (
          <span
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-xl',
              tones[tone] || tones.royal,
            )}
          >
            <Icon className="h-[18px] w-[18px]" />
          </span>
        )}
      </div>
      {loading ? (
        <div className="mt-3 h-8 w-24 skeleton" />
      ) : (
        <p className="mt-2 text-[28px] font-semibold leading-none tracking-[-0.03em] text-navy-900">
          {value}
        </p>
      )}
      <div className="mt-2 flex items-center gap-2">
        {trend && (
          <span className={cn('text-xs font-semibold', trend.positive ? 'text-emerald-600' : 'text-ink-soft')}>
            {trend.label}
          </span>
        )}
        {helper && <p className="text-xs text-ink-soft">{helper}</p>}
      </div>
    </div>
  );
}
