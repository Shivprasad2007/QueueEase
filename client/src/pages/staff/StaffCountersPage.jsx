import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  MonitorCog,
  PhoneCall,
  RefreshCw,
  TriangleAlert,
  UsersRound,
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '../../components/ui/Card.jsx';
import Button, { buttonStyles } from '../../components/ui/Button.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { Alert, EmptyState, PageHeader } from '../../components/ui/Common.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useLiveData } from '../../hooks/useLiveData.js';
import { formatMinutes } from '../../lib/format.js';

export default function StaffCountersPage() {
  const toast = useToast();
  const [actionId, setActionId] = useState(null);

  const loader = () => api.get('/staff/overview').then((response) => response.data.data);
  const { data, loading, refreshing, error, refresh, reload } = useLiveData(loader, []);

  const counters = data?.counters || [];
  const totals = data?.totals || {};

  async function toggleCounter(counter) {
    setActionId(counter.id);
    try {
      const response = await api.patch(`/staff/counters/${counter.id}/availability`, {
        isAvailable: !counter.isAvailable,
      });
      toast.success(response.data.message, `${counter.name} is now ${counter.isAvailable ? 'closed' : 'open'}.`);
      reload();
    } catch (toggleError) {
      toast.error('Could not update counter', getErrorMessage(toggleError));
    } finally {
      setActionId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Service points"
        title="My counters"
        description="Open or close the counters assigned to you and jump straight into the queue workspace."
        actions={
          <Button variant="secondary" onClick={refresh} loading={refreshing}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Could not load counters">
          {getErrorMessage(error)}
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Assigned counters"
          value={totals.counters ?? 0}
          helper="Across all services"
          icon={MonitorCog}
          tone="navy"
          loading={loading}
        />
        <StatCard
          label="Open now"
          value={totals.openCounters ?? 0}
          helper="Accepting calls"
          icon={CheckCircle2}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          label="Waiting tokens"
          value={totals.waiting ?? 0}
          helper="Across your services"
          icon={UsersRound}
          tone="amber"
          loading={loading}
        />
        <StatCard
          label="Active calls"
          value={totals.activeCalls ?? 0}
          helper="Tokens at your counters"
          icon={PhoneCall}
          tone="royal"
          loading={loading}
        />
      </div>

      {loading && (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 2 }).map((_, index) => (
            <div key={index} className="card h-56 p-5">
              <div className="skeleton h-5 w-1/2" />
              <div className="mt-3 skeleton h-4 w-2/3" />
              <div className="mt-6 skeleton h-16 w-full" />
              <div className="mt-4 skeleton h-9 w-full" />
            </div>
          ))}
        </div>
      )}

      {!loading && !counters.length && (
        <Card>
          <EmptyState
            icon={MonitorCog}
            title="No counters assigned yet"
            description="Ask an administrator to assign you to one or more counters. Once assigned, those counters will appear here."
          />
        </Card>
      )}

      {!loading && counters.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {counters.map((counter) => (
            <Card key={counter.id} className="overflow-hidden">
              <CardHeader
                icon={MonitorCog}
                title={counter.name}
                description={counter.service.name}
                action={<StatusBadge status={counter.isAvailable && counter.isActive ? 'OPEN' : 'CLOSED'} />}
              />

              <CardBody className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <MiniStat label="Queue" value={<StatusBadge status={counter.queueStatus} />} />
                  <MiniStat label="Waiting" value={counter.waitingCount} />
                  <MiniStat label="Completed" value={counter.completedToday} />
                  <MiniStat label="Avg time" value={formatMinutes(counter.service.avgServiceMinutes)} />
                </div>

                <div className="rounded-xl border border-slate-200 bg-surface-25 px-3.5 py-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                    Currently serving
                  </p>
                  {counter.currentToken ? (
                    <div className="mt-1 flex items-center gap-2">
                      <span className="rounded-lg bg-royal-600 px-2 py-1 text-[11px] font-bold text-white">
                        {counter.currentToken.label}
                      </span>
                      <span className="truncate text-[12px] font-medium text-ink">
                        {counter.currentToken.customerName}
                      </span>
                    </div>
                  ) : (
                    <p className="mt-1 text-[12px] text-ink-soft">No active token at this counter.</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/app/staff/dashboard?counter=${counter.id}`}
                    className={buttonStyles('primary', 'sm')}
                  >
                    Serve this counter <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Button
                    variant={counter.isAvailable ? 'secondary' : 'success'}
                    size="sm"
                    loading={actionId === counter.id}
                    onClick={() => toggleCounter(counter)}
                  >
                    {counter.isAvailable ? 'Close counter' : 'Open counter'}
                  </Button>
                  {!counter.isActive && (
                    <span className="text-[11px] font-medium text-red-600">
                      Inactive — contact an administrator
                    </span>
                  )}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function MiniStat({ label, value }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-white px-2.5 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-faint">{label}</p>
      <div className="mt-1 text-[13px] font-semibold text-ink">{value}</div>
    </div>
  );
}
