import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/format.js';

export default function Pagination({ page = 1, totalPages = 1, total, limit, onChange, className }) {
  if (!totalPages || totalPages <= 1) {
    return total !== undefined ? (
      <p className={cn('text-xs text-ink-soft', className)}>
        {total} {total === 1 ? 'record' : 'records'}
      </p>
    ) : null;
  }

  const pages = [];
  const start = Math.max(1, Math.min(page - 1, totalPages - 2));
  const end = Math.min(totalPages, start + 2);
  for (let index = start; index <= end; index += 1) pages.push(index);

  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-3', className)}>
      <p className="text-xs text-ink-soft">
        {total !== undefined && <span className="font-medium text-ink-muted">{total}</span>} records · page{' '}
        {page} of {totalPages}
      </p>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChange(page - 1)}
          disabled={page <= 1}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-ink-muted transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          aria-label="Previous page"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        {pages.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onChange(item)}
            className={cn(
              'flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 text-xs font-semibold transition',
              item === page
                ? 'border-navy-900 bg-navy-900 text-white'
                : 'border-slate-200 bg-white text-ink-muted hover:bg-slate-50',
            )}
          >
            {item}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onChange(page + 1)}
          disabled={page >= totalPages}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-ink-muted transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          aria-label="Next page"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
