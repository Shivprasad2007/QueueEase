import { Inbox } from 'lucide-react';
import { cn } from '../../lib/format.js';

export default function DataTable({
  columns,
  rows,
  rowKey = (row) => row.id,
  loading = false,
  skeletonRows = 5,
  emptyTitle = 'Nothing to show yet',
  emptyDescription,
  emptyAction,
  emptyIcon: EmptyIcon = Inbox,
  className,
}) {
  return (
    <div className={cn('table-shell', className)}>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} className={column.headerClassName} scope="col">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading &&
              Array.from({ length: skeletonRows }).map((_, rowIndex) => (
                <tr key={`skeleton-${rowIndex}`}>
                  {columns.map((column) => (
                    <td key={column.key}>
                      <div className="skeleton h-4 w-3/4 max-w-[180px]" />
                    </td>
                  ))}
                </tr>
              ))}
            {!loading &&
              rows.map((row) => (
                <tr key={rowKey(row)}>
                  {columns.map((column) => (
                    <td key={column.key} className={column.className}>
                      {column.render ? column.render(row) : row[column.key]}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {!loading && !rows.length && (
        <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <EmptyIcon className="h-6 w-6" />
          </span>
          <h3 className="mt-4 text-sm font-semibold text-ink">{emptyTitle}</h3>
          {emptyDescription && (
            <p className="mt-1 max-w-sm text-[13px] leading-5 text-ink-soft">{emptyDescription}</p>
          )}
          {emptyAction && <div className="mt-4">{emptyAction}</div>}
        </div>
      )}
    </div>
  );
}
