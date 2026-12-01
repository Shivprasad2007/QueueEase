import { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCheck,
  Info,
  RefreshCw,
  Ticket,
  TriangleAlert,
  UsersRound,
} from 'lucide-react';
import { Card } from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { Alert, EmptyState, PageHeader, Spinner } from '../../components/ui/Common.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { useSocket } from '../../context/SocketContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useLiveData } from '../../hooks/useLiveData.js';
import { cn, formatDateTime, timeAgo } from '../../lib/format.js';

const TYPE_META = {
  TOKEN: { icon: Ticket, tone: 'bg-royal-50 text-royal-700', label: 'Token' },
  QUEUE: { icon: UsersRound, tone: 'bg-amber-50 text-amber-700', label: 'Queue' },
  SYSTEM: { icon: Info, tone: 'bg-slate-100 text-slate-600', label: 'System' },
};

export default function CustomerNotificationsPage() {
  const toast = useToast();
  const { notificationVersion } = useSocket();
  const [page, setPage] = useState(1);
  const [markingAll, setMarkingAll] = useState(false);
  const [markingId, setMarkingId] = useState(null);

  const loader = () =>
    api
      .get('/customer/notifications', { params: { page, limit: 20 } })
      .then((response) => response.data.data);

  const { data, loading, refreshing, error, refresh, reload } = useLiveData(loader, [
    page,
    notificationVersion,
  ]);

  useEffect(() => {
    if (notificationVersion > 0) setPage(1);
  }, [notificationVersion]);

  async function handleMarkOne(notification) {
    setMarkingId(notification.id);
    try {
      await api.patch(`/customer/notifications/${notification.id}/read`);
      reload();
    } catch (markError) {
      toast.error('Could not update notification', getErrorMessage(markError));
    } finally {
      setMarkingId(null);
    }
  }

  async function handleMarkAll() {
    setMarkingAll(true);
    try {
      const response = await api.post('/customer/notifications/read-all');
      toast.success('Notifications updated', response.data.message);
      reload();
    } catch (markError) {
      toast.error('Could not mark notifications as read', getErrorMessage(markError));
    } finally {
      setMarkingAll(false);
    }
  }

  const items = data?.items || [];
  const unreadCount = data?.unreadCount || 0;
  const pagination = data?.pagination;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Updates"
        title="Notifications"
        description="Live updates when your token is called, completed, cancelled or affected by a queue status change."
        actions={
          <>
            <Button variant="secondary" onClick={refresh} loading={refreshing}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Button onClick={handleMarkAll} loading={markingAll} disabled={!unreadCount}>
              <CheckCheck className="h-4 w-4" /> Mark all read
            </Button>
          </>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Could not load notifications">
          {getErrorMessage(error)}
        </Alert>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-ink-soft">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
            <BellRing className="h-4 w-4" />
          </span>
          <span>
            <span className="font-semibold text-ink">{unreadCount}</span> unread{' '}
            {unreadCount === 1 ? 'notification' : 'notifications'}
          </span>
        </div>
        {refreshing && (
          <span className="flex items-center gap-1.5 text-[11px] text-ink-soft">
            <Spinner className="h-3.5 w-3.5" /> Checking for updates
          </span>
        )}
      </div>

      <Card>
        {loading ? (
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="flex gap-3 px-5 py-4">
                <div className="skeleton h-9 w-9 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-4 w-1/3" />
                  <div className="skeleton h-3 w-4/5" />
                </div>
              </div>
            ))}
          </div>
        ) : !items.length ? (
          <EmptyState
            icon={Bell}
            title="No notifications yet"
            description="When you generate a token or your queue changes, updates will be delivered here in real time."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((notification) => {
              const meta = TYPE_META[notification.type] || TYPE_META.SYSTEM;
              const Icon = meta.icon;
              return (
                <li
                  key={notification.id}
                  className={cn(
                    'flex flex-col gap-3 px-5 py-4 transition sm:flex-row sm:items-start',
                    !notification.isRead && 'bg-royal-50/40',
                  )}
                >
                  <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', meta.tone)}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-ink">{notification.title}</p>
                      <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-ink-soft">
                        {meta.label}
                      </span>
                      {!notification.isRead && (
                        <span className="h-1.5 w-1.5 rounded-full bg-royal-500" aria-label="Unread" />
                      )}
                    </div>
                    <p className="mt-1 text-[13px] leading-6 text-ink-muted">{notification.message}</p>
                    <p className="mt-1 text-[11px] text-ink-faint">
                      {timeAgo(notification.sentAt)} · {formatDateTime(notification.sentAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 self-start">
                    {!notification.isRead && (
                      <Button
                        variant="secondary"
                        size="xs"
                        loading={markingId === notification.id}
                        onClick={() => handleMarkOne(notification)}
                      >
                        Mark read
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {!loading && items.length > 0 && (
        <Pagination
          page={pagination?.page || 1}
          totalPages={pagination?.totalPages || 1}
          total={pagination?.total}
          onChange={setPage}
        />
      )}
    </div>
  );
}
