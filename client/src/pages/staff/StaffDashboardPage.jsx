import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CircleDot,
  Clock3,
  ListOrdered,
  MonitorCog,
  PhoneCall,
  QrCode,
  RefreshCw,
  RotateCcw,
  SkipForward,
  TriangleAlert,
  UsersRound,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, CardBody, CardHeader } from '../../components/ui/Card.jsx';
import Button, { buttonStyles } from '../../components/ui/Button.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { Alert, EmptyState, LiveDot, PageHeader, Spinner } from '../../components/ui/Common.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useLiveData } from '../../hooks/useLiveData.js';
import { formatDateTime, formatMinutes, formatTime } from '../../lib/format.js';

export default function StaffDashboardPage() {
  const { user } = useAuth();
  const { connected } = useSocket();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeCounterId, setActiveCounterId] = useState(
    () => Number(searchParams.get('counter')) || null,
  );
  const [action, setAction] = useState('');

  const loader = async () => {
    const overviewResponse = await api.get('/staff/overview');
    const overview = overviewResponse.data.data;
    let workspace = null;
    if (activeCounterId) {
      const workspaceResponse = await api.get(`/staff/counters/${activeCounterId}/queue`);
      workspace = workspaceResponse.data.data;
    }
    return { overview, workspace };
  };

  const { data, loading, refreshing, error, refresh, reload } = useLiveData(loader, [activeCounterId], {
    poll: true,
  });

  const counters = data?.overview?.counters || [];
  const workspace = data?.workspace;

  useEffect(() => {
    if (!counters.length) return;
    if (!activeCounterId || !counters.some((counter) => counter.id === activeCounterId)) {
      const requested = Number(searchParams.get('counter'));
      const next = counters.some((counter) => counter.id === requested) ? requested : counters[0].id;
      setActiveCounterId(next);
      setSearchParams({ counter: String(next) }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counters]);

  function selectCounter(counterId) {
    setActiveCounterId(counterId);
    setSearchParams({ counter: String(counterId) }, { replace: true });
  }

  const current = workspace?.currentToken;
  const waiting = workspace?.waiting || [];
  const skipped = workspace?.skipped || [];
  const recentCompleted = workspace?.recentCompleted || [];
  const counter = workspace?.counter;
  const queueStatus = workspace?.queueStatus || 'NOT_OPENED';
  const queueOpen = queueStatus === 'OPEN';

  const actionHint = useMemo(() => {
    if (!counter) return 'Select a counter to begin.';
    if (!counter.isActive) return 'This counter is inactive. Contact an administrator.';
    if (!counter.isAvailable) return 'Open this counter to call the next token.';
    if (!queueOpen) return `The queue is ${queueStatus.toLowerCase()} and cannot call new tokens.`;
    if (current) return `Token ${current.label} is active. Complete, skip or recall it first.`;
    return 'Ready to call the next waiting token.';
  }, [counter, queueOpen, queueStatus, current]);

  async function runAction(key, request, successMessage) {
    setAction(key);
    try {
      const response = await request();
      toast.success(successMessage, response?.data?.message);
      await reload();
    } catch (actionError) {
      toast.error('Action could not be completed', getErrorMessage(actionError));
    } finally {
      setAction('');
    }
  }

  function toggleAvailability() {
    if (!counter) return;
    runAction(
      'availability',
      () => api.patch(`/staff/counters/${counter.id}/availability`, { isAvailable: !counter.isAvailable }),
      counter.isAvailable ? 'Counter closed' : 'Counter opened',
    );
  }

  function callNext() {
    if (!counter) return;
    runAction(
      'call',
      () => api.post(`/staff/counters/${counter.id}/call-next`),
      'Next token called',
    );
  }

  function tokenAction(verb, token, label) {
    if (!counter) return;
    runAction(
      `${verb}-${token.id}`,
      () => api.post(`/staff/tokens/${token.id}/${verb}`, { counterId: counter.id }),
      label,
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Counter workspace · ${user?.name || ''}`}
        title="Serve the live queue"
        description="Open your counter, call the next token and keep every customer informed in real time."
        actions={
          <>
            <div className="hidden rounded-full border border-slate-200 bg-white px-2.5 py-1.5 sm:block">
              <LiveDot connected={connected} />
            </div>
            <Link to="/app/staff/scan" className={buttonStyles('secondary', 'md')}>
              <QrCode className="h-4 w-4" /> Scan QR
            </Link>
            <Button variant="secondary" onClick={refresh} loading={refreshing}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Workspace unavailable">
          {getErrorMessage(error)}
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="My counters"
          value={data?.overview?.totals.counters ?? 0}
          helper={`${data?.overview?.totals.openCounters ?? 0} open now`}
          icon={MonitorCog}
          tone="navy"
          loading={loading}
        />
        <StatCard
          label="Waiting"
          value={data?.overview?.totals.waiting ?? 0}
          helper="Across assigned services"
          icon={UsersRound}
          tone="amber"
          loading={loading}
        />
        <StatCard
          label="Active calls"
          value={data?.overview?.totals.activeCalls ?? 0}
          helper="Tokens at a counter"
          icon={PhoneCall}
          tone="royal"
          loading={loading}
        />
        <StatCard
          label="Completed today"
          value={data?.overview?.totals.completedToday ?? 0}
          helper="Across my counters"
          icon={CheckCircle2}
          tone="emerald"
          loading={loading}
        />
      </div>

      {loading && !data && (
        <Card>
          <CardBody className="py-16">
            <div className="flex flex-col items-center gap-3">
              <Spinner className="h-7 w-7" />
              <p className="text-xs text-ink-soft">Loading your counter workspace…</p>
            </div>
          </CardBody>
        </Card>
      )}

      {!loading && !counters.length && (
        <Card>
          <EmptyState
            icon={MonitorCog}
            title="No counters assigned"
            description="An administrator needs to assign at least one counter to your staff account before you can serve the queue."
            action={
              <Link to="/app/staff/counters" className={buttonStyles('secondary', 'sm')}>
                View my counters <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
        </Card>
      )}

      {counters.length > 0 && (
        <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
          <div className="space-y-6">
            <Card>
              <CardHeader
                icon={MonitorCog}
                title="Counter"
                description="Choose the counter you are serving at right now."
                action={
                  <Link
                    to="/app/staff/counters"
                    className="text-xs font-semibold text-royal-700 hover:text-royal-800"
                  >
                    Manage counters
                  </Link>
                }
              />
              <CardBody>
                <div className="flex flex-wrap gap-2">
                  {counters.map((item) => {
                    const selected = item.id === activeCounterId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectCounter(item.id)}
                        className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                          selected
                            ? 'border-navy-900 bg-navy-900 text-white shadow-sm'
                            : 'border-slate-200 bg-white text-ink hover:border-slate-300 hover:bg-surface-25'
                        }`}
                      >
                        <p className="text-[13px] font-semibold">{item.name}</p>
                        <p className={`mt-0.5 text-[10px] ${selected ? 'text-navy-200' : 'text-ink-soft'}`}>
                          {item.service.name} · {item.waitingCount} waiting
                        </p>
                      </button>
                    );
                  })}
                </div>

                {counter && (
                  <div className="mt-5 flex flex-col gap-4 rounded-2xl border border-slate-200 bg-surface-25 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-navy-900">{counter.name}</p>
                        <StatusBadge status={queueStatus} />
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                            counter.isAvailable
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 bg-slate-100 text-slate-600'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              counter.isAvailable ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                          />
                          {counter.isAvailable ? 'Counter open' : 'Counter closed'}
                        </span>
                      </div>
                      <p className="mt-1 text-[12px] text-ink-soft">
                        {counter.service.name} · average handling {formatMinutes(counter.service.avgServiceMinutes)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button
                        variant={counter.isAvailable ? 'secondary' : 'success'}
                        size="sm"
                        loading={action === 'availability'}
                        onClick={toggleAvailability}
                      >
                        {counter.isAvailable ? 'Close counter' : 'Open counter'}
                      </Button>
                      <Button
                        size="sm"
                        onClick={callNext}
                        loading={action === 'call'}
                        disabled={!counter.isAvailable || !queueOpen || Boolean(current)}
                        title={actionHint}
                      >
                        <PhoneCall className="h-3.5 w-3.5" /> Call next
                      </Button>
                    </div>
                  </div>
                )}

                <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-5 text-ink-soft">
                  <CircleDot className="mt-0.5 h-3 w-3 shrink-0" /> {actionHint}
                </p>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                icon={PhoneCall}
                title="Now serving"
                description="The token currently active at this counter."
                action={
                  current ? (
                    <StatusBadge status="CALLED" />
                  ) : (
                    <span className="text-[11px] font-medium text-ink-soft">No active call</span>
                  )
                }
              />
              <CardBody>
                {!current && (
                  <EmptyState
                    icon={PhoneCall}
                    title="Ready for the next customer"
                    description={
                      counter?.isAvailable && queueOpen
                        ? 'Call the next waiting token when you are ready to serve.'
                        : 'Open the counter and confirm the queue is open before calling a token.'
                    }
                    action={
                      counter?.isAvailable && queueOpen ? (
                        <Button size="sm" onClick={callNext} loading={action === 'call'}>
                          <PhoneCall className="h-3.5 w-3.5" /> Call next token
                        </Button>
                      ) : null
                    }
                  />
                )}

                {current && (
                  <div className="rounded-2xl border border-royal-300 bg-royal-50/60 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-royal-700">
                          Now calling
                        </p>
                        <p className="mt-1 text-4xl font-semibold leading-none tracking-[-0.04em] text-navy-900">
                          {current.label}
                        </p>
                        <p className="mt-2 text-sm font-medium text-ink-muted">
                          {current.customer.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-ink-soft">
                          Called at {formatTime(current.lastCalledAt)} · {current.customer.phone}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={action === `recall-${current.id}`}
                          onClick={() => tokenAction('recall', current, 'Token recalled')}
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Recall
                        </Button>
                        <Button
                          variant="danger-ghost"
                          size="sm"
                          loading={action === `skip-${current.id}`}
                          onClick={() => tokenAction('skip', current, 'Token skipped')}
                        >
                          <SkipForward className="h-3.5 w-3.5" /> No-show
                        </Button>
                        <Button
                          variant="success"
                          size="sm"
                          loading={action === `complete-${current.id}`}
                          onClick={() => tokenAction('complete', current, 'Service completed')}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Complete
                        </Button>
                      </div>
                    </div>
                    <div className="mt-4 grid gap-2 border-t border-royal-200 pt-3 text-[12px] text-royal-900 sm:grid-cols-3">
                      <span>Generated {formatDateTime(current.createdAt)}</span>
                      <span>Token status: called</span>
                      <span>Counter: {counter?.name}</span>
                    </div>
                  </div>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                icon={ListOrdered}
                title="Waiting queue"
                description="Oldest token first. The list updates automatically."
                action={
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                    {waiting.length} waiting
                  </span>
                }
              />
              <CardBody className="pt-1">
                {!waiting.length ? (
                  <EmptyState
                    icon={UsersRound}
                    title="The queue is clear"
                    description="There are no waiting tokens for this service right now."
                  />
                ) : (
                  <ol className="divide-y divide-slate-100">
                    {waiting.map((token) => (
                      <li key={token.id} className="flex items-center gap-3 py-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[11px] font-bold text-slate-600">
                          {token.position}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-semibold text-ink">
                            {token.label} · {token.customer.name}
                          </p>
                          <p className="text-[11px] text-ink-soft">
                            Generated {formatTime(token.createdAt)} · est. {formatMinutes(token.estimatedWaitMinutes)}
                          </p>
                        </div>
                        <span className="text-[11px] text-ink-faint">{token.customer.phone}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </CardBody>
            </Card>
          </div>

          <div className="space-y-6">
            <Card>
              <CardHeader icon={SkipForward} title="Skipped tokens" description="No-shows you can call again." />
              <CardBody className="pt-1">
                {!skipped.length ? (
                  <p className="py-6 text-center text-xs text-ink-soft">No skipped tokens at this counter.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {skipped.map((token) => (
                      <div key={token.id} className="flex items-center gap-2 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-semibold text-ink">{token.label}</p>
                          <p className="text-[11px] text-ink-soft">
                            {token.customer.name} · skipped {formatTime(token.skippedAt)}
                          </p>
                        </div>
                        <Button
                          variant="secondary"
                          size="xs"
                          loading={action === `call-again-${token.id}`}
                          disabled={Boolean(current) || !counter?.isAvailable}
                          onClick={() => tokenAction('call-again', token, 'Token called again')}
                        >
                          Call again
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader icon={CheckCircle2} title="Recently completed" description="Latest services at this counter." />
              <CardBody className="pt-1">
                {!recentCompleted.length ? (
                  <p className="py-6 text-center text-xs text-ink-soft">Nothing completed yet today.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {recentCompleted.map((token) => (
                      <div key={token.id} className="flex items-center justify-between gap-2 py-3">
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-ink">{token.label}</p>
                          <p className="truncate text-[11px] text-ink-soft">{token.customer.name}</p>
                        </div>
                        <span className="text-[11px] text-ink-faint">{formatTime(token.completedAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-soft">
                <Clock3 className="h-3.5 w-3.5" /> Queue guidance
              </div>
              <ul className="mt-3 space-y-2 text-[12px] leading-5 text-ink-soft">
                <li>Complete every token after service so waits stay accurate.</li>
                <li>Mark genuinely absent customers as a no-show, then call them again if they return.</li>
                <li>Close your counter when you leave — customers see live counter availability.</li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
