import { useState } from 'react';
import { History, RefreshCw, Ticket, TriangleAlert } from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import Segmented from '../../components/ui/Segmented.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { Alert, PageHeader } from '../../components/ui/Common.jsx';
import TokenDetailModal from '../../components/domain/TokenDetailModal.jsx';
import { StarRating } from '../../components/domain/TokenFeedback.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { useAppConfig } from '../../context/AppConfigContext.jsx';
import { useLiveData } from '../../hooks/useLiveData.js';
import { formatDateTime } from '../../lib/format.js';

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'All' },
  { value: 'WAITING', label: 'Waiting' },
  { value: 'CALLED', label: 'Called' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'SKIPPED', label: 'Skipped' },
];

export default function CustomerHistoryPage() {
  const { allowCustomerCancel } = useAppConfig();
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(1);
  const [selectedToken, setSelectedToken] = useState(null);

  const loader = () =>
    api
      .get('/customer/tokens', {
        params: {
          page,
          limit: 15,
          ...(status !== 'ALL' ? { status } : {}),
        },
      })
      .then((response) => response.data.data);

  const { data, loading, refreshing, error, refresh, reload } = useLiveData(loader, [status, page]);

  const items = data?.items || [];
  const pagination = data?.pagination;

  const columns = [
    {
      key: 'token',
      label: 'Token',
      render: (row) => (
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-royal-50 text-[10px] font-bold text-royal-700">
            {row.service.prefix}
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-ink">{row.label}</p>
            <p className="truncate text-[11px] text-ink-soft">{row.service.name}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'generated',
      label: 'Generated',
      render: (row) => <span className="text-[13px] text-ink-muted">{formatDateTime(row.createdAt)}</span>,
    },
    {
      key: 'called',
      label: 'Called at',
      render: (row) => <span className="text-[13px] text-ink-muted">{formatDateTime(row.lastCalledAt)}</span>,
    },
    {
      key: 'counter',
      label: 'Counter',
      render: (row) => (
        <span className="text-[13px] text-ink-muted">{row.counter?.name || '—'}</span>
      ),
    },
    {
      key: 'feedback',
      label: 'Feedback',
      render: (row) => {
        if (row.feedback) return <StarRating value={row.feedback.rating} size="sm" />;
        if (row.status === 'COMPLETED') {
          return <span className="text-[11px] font-medium text-royal-700">Ready to rate</span>;
        }
        return <span className="text-[12px] text-ink-faint">—</span>;
      },
    },
    {
      key: 'actions',
      label: '',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (row) => (
        <Button variant="ghost" size="xs" onClick={() => setSelectedToken(row.id)}>
          {row.status === 'COMPLETED' && !row.feedback ? 'Rate / details' : 'Details'}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Your records"
        title="Token history"
        description="Every token you have generated, with outcomes, timestamps and service details."
        actions={
          <Button variant="secondary" onClick={refresh} loading={refreshing}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Could not load history">
          {getErrorMessage(error)}
        </Alert>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented
          options={STATUS_OPTIONS}
          value={status}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
        <p className="text-xs text-ink-soft">
          {pagination ? `${pagination.total} token${pagination.total === 1 ? '' : 's'} recorded` : 'Loading…'}
        </p>
      </div>

      <DataTable
        columns={columns}
        rows={items}
        loading={loading}
        emptyIcon={status === 'ALL' ? History : Ticket}
        emptyTitle={status === 'ALL' ? 'No tokens yet' : `No ${status.toLowerCase()} tokens`}
        emptyDescription={
          status === 'ALL'
            ? 'Generate your first token from the services page and it will appear here.'
            : 'Try another status filter or clear the filter to see all of your tokens.'
        }
        emptyAction={
          status !== 'ALL' ? (
            <Button variant="secondary" size="sm" onClick={() => setStatus('ALL')}>
              Show all tokens
            </Button>
          ) : null
        }
      />

      {!loading && items.length > 0 && (
        <Pagination
          page={pagination?.page || 1}
          totalPages={pagination?.totalPages || 1}
          total={pagination?.total}
          onChange={(nextPage) => {
            setPage(nextPage);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      <TokenDetailModal
        open={Boolean(selectedToken)}
        tokenId={selectedToken}
        onClose={() => setSelectedToken(null)}
        onChanged={reload}
        allowCancel={allowCustomerCancel}
      />
    </div>
  );
}
