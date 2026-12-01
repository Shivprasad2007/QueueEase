import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Gauge,
  Layers3,
  ListOrdered,
  RefreshCw,
  Ticket,
  Timer,
  TriangleAlert,
  UsersRound,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardBody, CardHeader } from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { Alert, PageHeader } from '../../components/ui/Common.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { useLiveData } from '../../hooks/useLiveData.js';
import { formatDateTime, formatMinutes, statusMeta } from '../../lib/format.js';

const STATUS_COLORS = {
  WAITING: '#f59e0b',
  CALLED: '#2548e8',
  COMPLETED: '#10b981',
  CANCELLED: '#94a3b8',
  SKIPPED: '#f97316',
};

export default function AdminDashboardPage() {
  const loader = () => api.get('/admin/overview').then((response) => response.data.data);
  const { data, loading, refreshing, error, refresh } = useLiveData(loader, []);

  const summary = data?.summary || {};
  const series = data?.series || [];
  const statusDistribution = (data?.statusDistribution || []).filter((entry) => entry.count > 0);
  const queues = data?.queues || [];
  const recentTokens = data?.recentTokens || [];

  const queueColumns = [
    {
      key: 'service',
      label: 'Service',
      render: (row) => (
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-[10px] font-bold text-navy-800">
            {row.prefix}
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-ink">{row.serviceName}</p>
            <p className="text-[11px] text-ink-soft">{row.totalCounters} counters</p>
          </div>
        </div>
      ),
    },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
    {
      key: 'waiting',
      label: 'Waiting',
      render: (row) => <span className="font-semibold text-ink">{row.waitingCount}</span>,
    },
    {
      key: 'serving',
      label: 'Now serving',
      render: (row) => <span className="text-[13px] text-ink-muted">{row.nowServing || '—'}</span>,
    },
    {
      key: 'completed',
      label: 'Completed',
      render: (row) => <span className="text-[13px] text-ink-muted">{row.completedToday}</span>,
    },
    {
      key: 'actions',
      label: '',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (row) => (
        <Link
          to="/app/admin/queues"
          className="text-xs font-semibold text-royal-700 hover:text-royal-800"
        >
          Manage
        </Link>
      ),
    },
  ];

  const tokenColumns = [
    {
      key: 'token',
      label: 'Token',
      render: (row) => (
        <div>
          <p className="font-semibold text-ink">{row.label}</p>
          <p className="text-[11px] text-ink-soft">{row.service.name}</p>
        </div>
      ),
    },
    {
      key: 'customer',
      label: 'Customer',
      render: (row) => (
        <div>
          <p className="text-[13px] font-medium text-ink">{row.customer.name}</p>
          <p className="text-[11px] text-ink-soft">{row.customer.phone}</p>
        </div>
      ),
    },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
    {
      key: 'generated',
      label: 'Generated',
      render: (row) => <span className="text-[12px] text-ink-soft">{formatDateTime(row.createdAt)}</span>,
    },
    {
      key: 'counter',
      label: 'Counter',
      render: (row) => <span className="text-[12px] text-ink-soft">{row.counter?.name || '—'}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations control centre"
        title="Today at a glance"
        description="Live queue health, service performance and recent token activity across the whole system."
        actions={
          <>
            <Link to="/app/admin/reports" className="hidden sm:inline-flex">
              <span className="text-xs font-semibold text-royal-700 hover:text-royal-800">Export report</span>
            </Link>
            <Button variant="secondary" onClick={refresh} loading={refreshing}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Dashboard data unavailable">
          {getErrorMessage(error)}
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Tokens generated"
          value={summary.generated ?? 0}
          helper="Today across all services"
          icon={Ticket}
          tone="royal"
          loading={loading}
        />
        <StatCard
          label="Waiting now"
          value={summary.waiting ?? 0}
          helper={`${summary.called ?? 0} currently called`}
          icon={UsersRound}
          tone="amber"
          loading={loading}
        />
        <StatCard
          label="Completed"
          value={summary.completed ?? 0}
          helper={`${summary.skipped ?? 0} skipped · ${summary.cancelled ?? 0} cancelled`}
          icon={CheckCircle2}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          label="Average wait"
          value={formatMinutes(summary.avgWaitMinutes)}
          helper={`Service avg ${formatMinutes(summary.avgServiceMinutes)}`}
          icon={Timer}
          tone="navy"
          loading={loading}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.7fr_1fr]">
        <Card>
          <CardHeader
            icon={Gauge}
            title="Token flow · last 7 days"
            description="Generated, completed and cancelled tokens by service date."
            action={
              <span className="text-[11px] text-ink-soft">
                {data?.generatedAt ? `Updated ${formatDateTime(data.generatedAt)}` : ''}
              </span>
            }
          />
          <CardBody>
            {loading ? (
              <div className="skeleton h-[280px] w-full" />
            ) : (
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={series} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="generatedFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#2548e8" stopOpacity={0.22} />
                        <stop offset="100%" stopColor="#2548e8" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="completedFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity={0.18} />
                        <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11, fill: '#667085' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11, fill: '#667085' }}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 12,
                        border: '1px solid #e3e9f2',
                        boxShadow: '0 12px 32px rgba(16,24,40,0.10)',
                        fontSize: 12,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="generated"
                      name="Generated"
                      stroke="#2548e8"
                      strokeWidth={2}
                      fill="url(#generatedFill)"
                    />
                    <Area
                      type="monotone"
                      dataKey="completed"
                      name="Completed"
                      stroke="#10b981"
                      strokeWidth={2}
                      fill="url(#completedFill)"
                    />
                    <Area
                      type="monotone"
                      dataKey="cancelled"
                      name="Cancelled"
                      stroke="#94a3b8"
                      strokeWidth={1.5}
                      fill="transparent"
                      strokeDasharray="4 4"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            icon={Layers3}
            title="Status distribution"
            description="All tokens in the last 7 days."
          />
          <CardBody>
            {loading ? (
              <div className="skeleton h-[248px] w-full" />
            ) : !statusDistribution.length ? (
              <div className="flex h-[248px] items-center justify-center text-xs text-ink-soft">
                No tokens recorded in this period.
              </div>
            ) : (
              <>
                <div className="h-[210px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={statusDistribution}
                        dataKey="count"
                        nameKey="status"
                        innerRadius={58}
                        outerRadius={84}
                        paddingAngle={3}
                        stroke="none"
                      >
                        {statusDistribution.map((entry) => (
                          <Cell key={entry.status} fill={STATUS_COLORS[entry.status] || '#94a3b8'} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          borderRadius: 12,
                          border: '1px solid #e3e9f2',
                          fontSize: 12,
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {statusDistribution.map((entry) => (
                    <div key={entry.status} className="flex items-center gap-2 text-[11px]">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: STATUS_COLORS[entry.status] }}
                      />
                      <span className="text-ink-soft">{statusMeta(entry.status).label}</span>
                      <span className="ml-auto font-semibold text-ink">{entry.count}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader icon={Clock3} title="Queue health" description="Open queues and service capacity today." />
          <CardBody className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <HealthStat label="Open queues" value={`${summary.openQueues ?? 0}`} tone="text-emerald-600" />
            <HealthStat label="Services" value={`${summary.services ?? 0}`} tone="text-royal-700" />
            <HealthStat
              label="Open counters"
              value={`${summary.openCounters ?? 0}/${summary.counters ?? 0}`}
              tone="text-navy-900"
            />
            <HealthStat label="Staff active" value={`${summary.staff ?? 0}`} tone="text-amber-600" />
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            icon={ListOrdered}
            title="Queue snapshot"
            description="Live counts by service."
            action={
              <Link
                to="/app/admin/queues"
                className="inline-flex items-center gap-1 text-xs font-semibold text-royal-700 hover:text-royal-800"
              >
                Open queues <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <CardBody className="space-y-2 pt-1">
            {loading && <div className="skeleton h-32 w-full" />}
            {!loading && !queues.length && (
              <p className="py-8 text-center text-xs text-ink-soft">No services configured yet.</p>
            )}
            {!loading &&
              queues.slice(0, 5).map((queue) => (
                <div
                  key={queue.serviceId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-100 text-[10px] font-bold text-navy-800">
                      {queue.prefix}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-semibold text-ink">{queue.serviceName}</p>
                      <p className="text-[10px] text-ink-soft">
                        {queue.nowServing ? `Now serving ${queue.nowServing}` : 'No active token'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-amber-700">{queue.waitingCount} waiting</span>
                    <StatusBadge status={queue.status} />
                  </div>
                </div>
              ))}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          icon={Ticket}
          title="Recent tokens"
          description="The latest tokens generated across all services."
          action={
            <Link
              to="/app/admin/tokens"
              className="inline-flex items-center gap-1 text-xs font-semibold text-royal-700 hover:text-royal-800"
            >
              All tokens <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        />
        <CardBody className="p-0 sm:p-0">
          <DataTable
            columns={tokenColumns}
            rows={recentTokens}
            loading={loading}
            emptyTitle="No tokens yet today"
            emptyDescription="Tokens generated by customers will appear here as soon as they are created."
            className="rounded-none border-0 shadow-none"
          />
        </CardBody>
      </Card>
    </div>
  );
}

function HealthStat({ label, value, tone }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-surface-25 px-3 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-ink-faint">{label}</p>
      <p className={`mt-1 text-lg font-semibold ${tone}`}>{value}</p>
    </div>
  );
}
