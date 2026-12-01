import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  CalendarCheck2,
  CircleCheckBig,
  Clock3,
  History,
  MapPin,
  RefreshCw,
  Ticket,
  Timer,
  TriangleAlert,
  XCircle,
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '../../components/ui/Card.jsx';
import Button, { buttonStyles } from '../../components/ui/Button.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { Alert, EmptyState, PageHeader, ProgressBar, Spinner } from '../../components/ui/Common.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import TokenDetailModal from '../../components/domain/TokenDetailModal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAppConfig } from '../../context/AppConfigContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useLiveData } from '../../hooks/useLiveData.js';
import {
  formatDateTime,
  formatMinutes,
  getGreeting,
  statusMeta,
  timeAgo,
} from '../../lib/format.js';

export default function CustomerDashboardPage() {
  const { user } = useAuth();
  const { allowCustomerCancel } = useAppConfig();
  const toast = useToast();
  const [selectedToken, setSelectedToken] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const loader = () => api.get('/customer/overview').then((response) => response.data.data);
  const { data, loading, refreshing, error, refresh, reload } = useLiveData(loader, []);

  async function handleCancel() {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      const response = await api.post(`/customer/tokens/${cancelTarget.id}/cancel`);
      toast.success('Token cancelled', response.data.message);
      setCancelTarget(null);
      reload();
    } catch (cancelError) {
      toast.error('Could not cancel token', getErrorMessage(cancelError));
    } finally {
      setCancelling(false);
    }
  }

  const activeTokens = data?.activeTokens || [];
  const recentTokens = data?.recentTokens || [];
  const notifications = data?.notifications || [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${getGreeting()}, ${user?.name?.split(' ')[0] || 'there'}`}
        title="Your live queue, at a glance"
        description="Track every active token, see your position update in real time and stay ahead of your turn."
        actions={
          <>
            <Button variant="secondary" onClick={refresh} loading={refreshing}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Link to="/app/customer/services" className={buttonStyles('primary', 'md')}>
              <Ticket className="h-4 w-4" /> Get a token
            </Link>
          </>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Live data unavailable">
          {getErrorMessage(error, 'We could not load your dashboard right now.')}
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active tokens"
          value={activeTokens.length}
          helper="Waiting or being called"
          icon={Ticket}
          tone="royal"
          loading={loading}
        />
        <StatCard
          label="Generated today"
          value={data?.today.generated ?? 0}
          helper="Across all services"
          icon={CalendarCheck2}
          tone="navy"
          loading={loading}
        />
        <StatCard
          label="Completed today"
          value={data?.today.completed ?? 0}
          helper="Services finished"
          icon={CircleCheckBig}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          label="Unread updates"
          value={data?.unreadCount ?? 0}
          helper="Notifications waiting"
          icon={Bell}
          tone="amber"
          loading={loading}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader
              icon={Timer}
              title="Active tokens"
              description="Positions refresh automatically as the queue moves."
              action={
                refreshing ? (
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-ink-soft">
                    <Spinner className="h-3.5 w-3.5" /> Syncing
                  </span>
                ) : null
              }
            />
            <CardBody className="space-y-4">
              {loading && (
                <div className="space-y-4">
                  <div className="skeleton h-40 w-full" />
                  <div className="skeleton h-24 w-full" />
                </div>
              )}

              {!loading && !activeTokens.length && (
                <EmptyState
                  icon={Ticket}
                  title="No active tokens"
                  description="When you generate a token, your live position, estimated wait and counter updates will appear here."
                  action={
                    <Link to="/app/customer/services" className={buttonStyles('primary', 'sm')}>
                      Browse services <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  }
                />
              )}

              {!loading &&
                activeTokens.map((token) => (
                  <ActiveTokenCard
                    key={token.id}
                    token={token}
                    allowCancel={allowCustomerCancel}
                    onView={() => setSelectedToken(token.id)}
                    onCancel={() => setCancelTarget(token)}
                  />
                ))}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              icon={History}
              title="Recent tokens"
              description="Your latest activity across all services."
              action={
                <Link
                  to="/app/customer/history"
                  className="text-xs font-semibold text-royal-700 hover:text-royal-800"
                >
                  Full history
                </Link>
              }
            />
            <CardBody className="pt-1">
              {loading && <div className="skeleton h-32 w-full" />}
              {!loading && !recentTokens.length && (
                <EmptyState
                  icon={History}
                  title="Your history starts here"
                  description="Generated tokens, service outcomes and cancellations will be listed here."
                />
              )}
              {!loading && recentTokens.length > 0 && (
                <div className="-mx-1 divide-y divide-slate-100">
                  {recentTokens.map((token) => (
                    <button
                      key={token.id}
                      type="button"
                      onClick={() => setSelectedToken(token.id)}
                      className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left transition hover:bg-surface-50"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-[11px] font-bold text-navy-800">
                        {token.label.split('-')[0]}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold text-ink">
                          {token.label} · {token.service.name}
                        </p>
                        <p className="text-[11px] text-ink-soft">{formatDateTime(token.createdAt)}</p>
                      </div>
                      <StatusBadge status={token.status} />
                    </button>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="overflow-hidden">
            <div className="relative overflow-hidden bg-navy-950 px-5 py-5 text-white sm:px-6">
              <div className="absolute inset-0 bg-grid opacity-[0.16]" aria-hidden="true" />
              <div className="relative">
                <div className="flex items-center gap-2 text-navy-200">
                  <MapPin className="h-4 w-4" />
                  <p className="text-[11px] font-semibold uppercase tracking-[0.13em]">How it works</p>
                </div>
                <p className="mt-3 text-lg font-semibold leading-7">
                  Arrive when it is actually your turn.
                </p>
                <p className="mt-2 text-[13px] leading-5 text-navy-200/75">
                  Generate a token, follow the live position, and head to the counter when your
                  number is called.
                </p>
              </div>
            </div>
            <CardBody className="space-y-3 pt-5">
              {[
                ['01', 'Choose a service and generate your token.'],
                ['02', 'Watch your position update as staff serve the queue.'],
                ['03', 'Proceed to the counter when your token is called.'],
              ].map(([step, text]) => (
                <div key={step} className="flex items-start gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-royal-50 text-[10px] font-bold text-royal-700">
                    {step}
                  </span>
                  <p className="text-[13px] leading-6 text-ink-muted">{text}</p>
                </div>
              ))}
              <Link
                to="/app/customer/services"
                className={buttonStyles('subtle', 'sm', 'mt-1 w-full')}
              >
                Explore services <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              icon={Bell}
              title="Latest updates"
              description="Calls, completions and queue announcements."
              action={
                <Link
                  to="/app/customer/notifications"
                  className="text-xs font-semibold text-royal-700 hover:text-royal-800"
                >
                  View all
                </Link>
              }
            />
            <CardBody className="pt-1">
              {loading && <div className="skeleton h-28 w-full" />}
              {!loading && !notifications.length && (
                <EmptyState
                  icon={Bell}
                  title="No updates yet"
                  description="Notifications about your tokens and queues will appear here."
                />
              )}
              {!loading && notifications.length > 0 && (
                <div className="space-y-2">
                  {notifications.map((notification) => (
                    <div
                      key={notification.id}
                      className="rounded-xl border border-slate-100 bg-surface-25 px-3 py-2.5"
                    >
                      <div className="flex items-start gap-2">
                        <span
                          className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                            notification.isRead ? 'bg-slate-300' : 'bg-royal-500'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="text-[12px] font-semibold text-ink">{notification.title}</p>
                          <p className="mt-0.5 line-clamp-2 text-[11px] leading-5 text-ink-soft">
                            {notification.message}
                          </p>
                          <p className="mt-0.5 text-[10px] text-ink-faint">
                            {timeAgo(notification.sentAt)}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      <TokenDetailModal
        open={Boolean(selectedToken)}
        tokenId={selectedToken}
        onClose={() => setSelectedToken(null)}
        onChanged={reload}
        allowCancel={allowCustomerCancel}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancel}
        loading={cancelling}
        title={`Cancel token ${cancelTarget?.label || ''}?`}
        description="This cannot be undone. You can generate a new token afterwards if the service is still open."
        confirmLabel="Cancel token"
        variant="danger"
      />
    </div>
  );
}

function ActiveTokenCard({ token, onView, onCancel, allowCancel }) {
  const isCalled = token.status === 'CALLED';
  const totalAhead = (token.position || 1) + (token.queueState?.waitingCount || 0);
  const progress = isCalled ? 100 : Math.max(8, Math.round((1 - (token.position || 1) / Math.max(totalAhead, 1)) * 100));

  return (
    <div
      className={`rounded-2xl border p-4 sm:p-5 ${
        isCalled ? 'border-royal-300 bg-royal-50/60' : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-soft">
              {token.service.name}
            </p>
            <StatusBadge status={token.status} />
          </div>
          <p className="mt-1 text-[34px] font-semibold leading-none tracking-[-0.04em] text-navy-900">
            {token.label}
          </p>
          <p className="mt-1 text-[11px] text-ink-soft">
            Generated {formatDateTime(token.createdAt)}
          </p>
        </div>
        <div className="text-right">
          {isCalled ? (
            <>
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-royal-700">
                Now calling
              </p>
              <p className="mt-1 text-sm font-semibold text-royal-800">
                {token.counter?.name || 'Proceed to the counter'}
              </p>
              <p className="mt-0.5 text-[11px] text-royal-700/80">Please be present now</p>
            </>
          ) : (
            <>
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-soft">
                Position
              </p>
              <p className="mt-1 text-2xl font-semibold text-navy-900">
                {token.position ?? '—'}
                <span className="ml-1 text-xs font-medium text-ink-soft">in line</span>
              </p>
              <p className="mt-0.5 text-[11px] text-ink-soft">
                {formatMinutes(token.estimatedWaitMinutes)} estimated
              </p>
            </>
          )}
        </div>
      </div>

      <div className="mt-4">
        <ProgressBar value={progress} tone={isCalled ? 'green' : 'royal'} />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-soft">
          <span>
            {token.queueState?.waitingCount ?? 0} waiting ·{' '}
            {token.queueState?.completedToday ?? 0} completed today
          </span>
          <span className={statusMeta(token.queueState?.status).accent}>
            Queue {String(token.queueState?.status || '').toLowerCase()}
          </span>
        </div>
      </div>

      {isCalled && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-royal-200 bg-white px-3.5 py-3 text-[12px] leading-5 text-royal-900">
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0" />
          Your token has been called. If you miss it, staff may mark it as a no-show.
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={onView}>
          View details
        </Button>
        {token.status === 'WAITING' && allowCancel && (
          <Button variant="danger-ghost" size="sm" onClick={onCancel}>
            <XCircle className="h-3.5 w-3.5" /> Cancel
          </Button>
        )}
      </div>
    </div>
  );
}
