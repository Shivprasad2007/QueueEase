import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CirclePause,
  CirclePlay,
  ListOrdered,
  RefreshCw,
  TriangleAlert,
  UsersRound,
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import Segmented from '../../components/ui/Segmented.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { Alert, EmptyState, PageHeader } from '../../components/ui/Common.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useLiveData } from '../../hooks/useLiveData.js';
import { formatMinutes } from '../../lib/format.js';

const FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'OPEN', label: 'Open' },
  { value: 'PAUSED', label: 'Paused' },
  { value: 'CLOSED', label: 'Closed' },
  { value: 'NOT_OPENED', label: 'Not opened' },
];

export default function AdminQueuesPage() {
  const toast = useToast();
  const [filter, setFilter] = useState('ALL');
  const [action, setAction] = useState('');

  const loader = () => api.get('/admin/queues').then((response) => response.data.data.queues);
  const { data, loading, refreshing, error, refresh, reload } = useLiveData(loader, []);

  const queues = useMemo(() => data || [], [data]);
  const filtered = useMemo(
    () => (filter === 'ALL' ? queues : queues.filter((queue) => queue.status === filter)),
    [queues, filter],
  );

  const totals = useMemo(
    () => ({
      open: queues.filter((queue) => queue.status === 'OPEN').length,
      paused: queues.filter((queue) => queue.status === 'PAUSED').length,
      closed: queues.filter((queue) => queue.status === 'CLOSED').length,
      waiting: queues.reduce((sum, queue) => sum + queue.waitingCount, 0),
      called: queues.reduce((sum, queue) => sum + queue.calledCount, 0),
    }),
    [queues],
  );

  async function setStatus(queue, status) {
    setAction(`${queue.serviceId}-${status}`);
    try {
      const response = await api.patch(`/admin/services/${queue.serviceId}/queue-status`, { status });
      toast.success('Queue updated', response.data.message);
      reload();
    } catch (statusError) {
      toast.error('Could not update queue', getErrorMessage(statusError));
    } finally {
      setAction('');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Live operations"
        title="Queue control"
        description="Open, pause or close each service queue. Status changes notify every customer holding an active token."
        actions={
          <Button variant="secondary" onClick={refresh} loading={refreshing}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Could not load queues">
          {getErrorMessage(error)}
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Open queues" value={totals.open} helper="Accepting tokens" icon={CirclePlay} tone="emerald" loading={loading} />
        <StatCard label="Paused" value={totals.paused} helper="Temporarily stopped" icon={CirclePause} tone="amber" loading={loading} />
        <StatCard label="Waiting tokens" value={totals.waiting} helper={`${totals.called} being called`} icon={UsersRound} tone="royal" loading={loading} />
        <StatCard label="Closed / unopened" value={totals.closed} helper="No new tokens" icon={ListOrdered} tone="slate" loading={loading} />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented options={FILTERS} value={filter} onChange={setFilter} />
        <p className="text-xs text-ink-soft">
          {filtered.length} of {queues.length} services
        </p>
      </div>

      {loading && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="card h-64 p-5">
              <div className="skeleton h-10 w-10" />
              <div className="mt-4 skeleton h-5 w-2/3" />
              <div className="mt-4 skeleton h-20 w-full" />
            </div>
          ))}
        </div>
      )}

      {!loading && !filtered.length && (
        <Card>
          <EmptyState
            icon={ListOrdered}
            title="No queues in this state"
            description="Try a different filter to see the other service queues."
            action={
              filter !== 'ALL' ? (
                <Button variant="secondary" size="sm" onClick={() => setFilter('ALL')}>
                  Show all queues
                </Button>
              ) : null
            }
          />
        </Card>
      )}

      {!loading && filtered.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {filtered.map((queue) => (
            <Card key={queue.serviceId} className="flex flex-col">
              <CardHeader
                icon={ListOrdered}
                title={queue.serviceName}
                description={`${queue.prefix} · ${formatMinutes(queue.avgServiceMinutes)} average handling`}
                action={<StatusBadge status={queue.status} />}
              />
              <CardBody className="flex flex-1 flex-col">
                <div className="grid grid-cols-4 gap-2">
                  <Count label="Waiting" value={queue.waitingCount} tone="text-amber-700" />
                  <Count label="Called" value={queue.calledCount} tone="text-royal-700" />
                  <Count label="Done" value={queue.completedToday} tone="text-emerald-700" />
                  <Count label="Skipped" value={queue.skippedToday} tone="text-orange-700" />
                </div>

                <div className="mt-3 rounded-xl border border-slate-100 bg-surface-25 px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-ink-faint">
                    Now serving
                  </p>
                  <p className="mt-0.5 truncate text-[12px] font-medium text-ink">
                    {queue.nowServing || (queue.queueId ? 'No token at a counter' : 'Queue not opened today')}
                  </p>
                </div>

                <p className="mt-3 text-[11px] text-ink-soft">
                  {queue.totalCounters} counter{queue.totalCounters === 1 ? '' : 's'} configured ·{' '}
                  {queue.cancelledToday} cancelled today
                </p>

                <div className="mt-auto flex flex-wrap gap-1.5 pt-4">
                  <Button
                    size="xs"
                    variant={queue.status === 'OPEN' ? 'subtle' : 'success'}
                    disabled={queue.status === 'OPEN'}
                    loading={action === `${queue.serviceId}-OPEN`}
                    onClick={() => setStatus(queue, 'OPEN')}
                  >
                    Open
                  </Button>
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={queue.status === 'PAUSED'}
                    loading={action === `${queue.serviceId}-PAUSED`}
                    onClick={() => setStatus(queue, 'PAUSED')}
                  >
                    <CirclePause className="h-3 w-3" /> Pause
                  </Button>
                  <Button
                    size="xs"
                    variant="danger-ghost"
                    disabled={queue.status === 'CLOSED'}
                    loading={action === `${queue.serviceId}-CLOSED`}
                    onClick={() => setStatus(queue, 'CLOSED')}
                  >
                    Close
                  </Button>
                  <Link
                    to={`/app/admin/tokens?serviceId=${queue.serviceId}`}
                    className="ml-auto inline-flex items-center gap-1 self-center text-[11px] font-semibold text-royal-700 hover:text-royal-800"
                  >
                    Tokens <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function Count({ label, value, tone }) {
  return (
    <div className="rounded-lg border border-slate-100 bg-white px-1.5 py-1.5 text-center">
      <p className={`text-base font-semibold ${tone}`}>{value}</p>
      <p className="text-[9px] font-semibold uppercase tracking-[0.05em] text-ink-faint">{label}</p>
    </div>
  );
}
