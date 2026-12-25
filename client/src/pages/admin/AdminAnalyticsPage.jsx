import { useState } from 'react';
import {
  BarChart3,
  CalendarRange,
  CheckCircle2,
  Clock3,
  Gauge,
  Layers3,
  MessageSquareText,
  RefreshCw,
  Star,
  Ticket,
  Timer,
  TriangleAlert,
  UsersRound,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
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
import Segmented from '../../components/ui/Segmented.jsx';
import { Alert, PageHeader } from '../../components/ui/Common.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { useLiveData } from '../../hooks/useLiveData.js';
import { formatMinutes } from '../../lib/format.js';

const RANGE_OPTIONS = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
];

const STATUS_COLORS = ['#f59e0b', '#2548e8', '#10b981', '#94a3b8', '#f97316'];

const TOOLTIP_STYLE = {
  borderRadius: 12,
  border: '1px solid #e3e9f2',
  boxShadow: '0 12px 32px rgba(16,24,40,0.10)',
  fontSize: 12,
};

export default function AdminAnalyticsPage() {
  const [range, setRange] = useState('7');

  const loader = () =>
    api.get('/admin/analytics', { params: { range } }).then((response) => response.data.data);
  const { data, loading, refreshing, error, refresh } = useLiveData(loader, [range]);

  const summary = data?.summary || {};
  const rangeSummary = data?.rangeSummary || {};
  const periodStats = data?.periodStats || {};
  const series = data?.series || [];
  const breakdown = data?.serviceBreakdown || [];
  const distribution = (data?.statusDistribution || []).filter((entry) => entry.count > 0);
  const peakHours = (data?.peakHours || []).filter((entry) => entry.count > 0);
  const staffPerformance = data?.staffPerformance || [];
  const feedback = data?.feedback || { total: 0, averageRating: 0, distribution: [] };
  const feedbackDistribution = [...(feedback.distribution || [])].reverse();
  const feedbackMax = Math.max(1, ...feedbackDistribution.map((entry) => entry.count));

  const columns = [
    {
      key: 'service',
      label: 'Service',
      render: (row) => (
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-navy-50 text-[10px] font-bold text-navy-800">
            {row.prefix}
          </span>
          <span className="font-semibold text-ink">{row.service}</span>
        </div>
      ),
    },
    { key: 'total', label: 'Total', render: (row) => <span className="font-semibold text-ink">{row.total}</span> },
    { key: 'completed', label: 'Completed', render: (row) => <span className="text-emerald-700">{row.completed}</span> },
    { key: 'cancelled', label: 'Cancelled', render: (row) => <span className="text-slate-500">{row.cancelled}</span> },
    { key: 'skipped', label: 'Skipped', render: (row) => <span className="text-orange-700">{row.skipped}</span> },
    {
      key: 'avgWait',
      label: 'Avg wait',
      render: (row) => <span className="text-[12px] text-ink-muted">{formatMinutes(row.avgWaitMinutes)}</span>,
    },
    {
      key: 'avg',
      label: 'Avg service',
      render: (row) => <span className="text-[12px] text-ink-muted">{formatMinutes(row.avgServiceMinutes)}</span>,
    },
    {
      key: 'completionRate',
      label: 'Completion',
      render: (row) => (
        <span className="text-[12px] font-semibold text-emerald-700">{formatPercent(row.completionRate)}</span>
      ),
    },
  ];

  const staffColumns = [
    {
      key: 'staff',
      label: 'Staff member',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{row.name}</p>
          <p className="truncate text-[11px] text-ink-soft">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'called',
      label: 'Tokens called',
      render: (row) => <span className="font-semibold text-ink">{row.tokensCalled}</span>,
    },
    {
      key: 'completed',
      label: 'Completed',
      render: (row) => <span className="text-emerald-700">{row.completed}</span>,
    },
    {
      key: 'skipped',
      label: 'Skipped',
      render: (row) => <span className="text-orange-700">{row.skipped}</span>,
    },
    {
      key: 'avgService',
      label: 'Avg service',
      render: (row) => (
        <span className="text-[12px] text-ink-muted">{formatMinutes(row.avgServiceMinutes)}</span>
      ),
    },
    {
      key: 'completionRate',
      label: 'Completion',
      render: (row) => (
        <span className="text-[12px] font-semibold text-emerald-700">{formatPercent(row.completionRate)}</span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Insights"
        title="Queue analytics"
        description="Understand demand patterns, service outcomes and handling time across the selected period."
        actions={
          <>
            <Segmented options={RANGE_OPTIONS} value={range} onChange={setRange} />
            <Button variant="secondary" onClick={refresh} loading={refreshing}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Analytics unavailable">
          {getErrorMessage(error)}
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Tokens today"
          value={summary.generated ?? 0}
          helper={`${summary.completed ?? 0} completed · ${summary.cancelled ?? 0} cancelled`}
          icon={Ticket}
          tone="royal"
          loading={loading}
        />
        <StatCard
          label="Average wait"
          value={formatMinutes(summary.avgWaitMinutes)}
          helper="Generated → called"
          icon={Timer}
          tone="amber"
          loading={loading}
        />
        <StatCard
          label="Average service"
          value={formatMinutes(summary.avgServiceMinutes)}
          helper="Called → completed"
          icon={Clock3}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          label="Service coverage"
          value={`${summary.openCounters ?? 0}/${summary.counters ?? 0}`}
          helper={`${summary.services ?? 0} services · ${summary.staff ?? 0} staff`}
          icon={UsersRound}
          tone="navy"
          loading={loading}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={`Tokens · ${range} days`}
          value={rangeSummary.generated ?? 0}
          helper={`${rangeSummary.completed ?? 0} completed · ${rangeSummary.cancelled ?? 0} cancelled`}
          icon={Ticket}
          tone="navy"
          loading={loading}
        />
        <StatCard
          label="Average wait"
          value={formatMinutes(rangeSummary.avgWaitMinutes)}
          helper={`Avg service ${formatMinutes(rangeSummary.avgServiceMinutes)}`}
          icon={Timer}
          tone="royal"
          loading={loading}
        />
        <StatCard
          label="Unique customers"
          value={rangeSummary.uniqueCustomers ?? 0}
          helper={`${rangeSummary.dailyAverageVisitors ?? 0} daily average visitors`}
          icon={UsersRound}
          tone="amber"
          loading={loading}
        />
        <StatCard
          label="Completion rate"
          value={formatPercent(rangeSummary.completionRate)}
          helper={`Cancelled ${formatPercent(rangeSummary.cancellationRate)} · No-show ${formatPercent(rangeSummary.noShowRate)}`}
          icon={CheckCircle2}
          tone="emerald"
          loading={loading}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {[
          ['daily', 'Today'],
          ['weekly', 'This week'],
          ['monthly', 'This month'],
        ].map(([key, title]) => {
          const period = periodStats[key] || {};
          return (
            <Card key={key}>
              <CardBody className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-soft">
                    {title}
                  </p>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatPercent(period.completionRate)} completion
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
                  <PeriodMetric label="Generated" value={period.generated ?? 0} loading={loading} />
                  <PeriodMetric label="Completed" value={period.completed ?? 0} loading={loading} />
                  <PeriodMetric label="Cancelled" value={period.cancelled ?? 0} loading={loading} />
                  <PeriodMetric
                    label="Avg wait"
                    value={formatMinutes(period.avgWaitMinutes)}
                    loading={loading}
                  />
                </div>
                <p className="mt-3 border-t border-slate-100 pt-3 text-[11px] text-ink-soft">
                  {period.uniqueVisitors ?? 0} unique visitors · avg service{' '}
                  {formatMinutes(period.avgServiceMinutes)}
                </p>
              </CardBody>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.7fr_1fr]">
        <Card>
          <CardHeader
            icon={Gauge}
            title={`Token flow · ${range} days`}
            description="Generated, completed and cancelled tokens per service day."
          />
          <CardBody>
            {loading ? (
              <div className="skeleton h-[290px] w-full" />
            ) : (
              <div className="h-[290px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={series} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="anGenerated" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#2548e8" stopOpacity={0.22} />
                        <stop offset="100%" stopColor="#2548e8" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" vertical={false} />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#667085' }} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#667085' }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Area type="monotone" dataKey="generated" name="Generated" stroke="#2548e8" strokeWidth={2} fill="url(#anGenerated)" />
                    <Area type="monotone" dataKey="completed" name="Completed" stroke="#10b981" strokeWidth={2} fill="transparent" />
                    <Area type="monotone" dataKey="cancelled" name="Cancelled" stroke="#94a3b8" strokeWidth={1.5} fill="transparent" strokeDasharray="4 4" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader icon={Layers3} title="Outcome mix" description="Status distribution for the period." />
          <CardBody>
            {loading ? (
              <div className="skeleton h-[260px] w-full" />
            ) : !distribution.length ? (
              <div className="flex h-[260px] items-center justify-center text-xs text-ink-soft">
                No token data for this period.
              </div>
            ) : (
              <>
                <div className="h-[210px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={distribution} dataKey="count" nameKey="status" innerRadius={58} outerRadius={86} paddingAngle={3} stroke="none">
                        {distribution.map((entry, index) => (
                          <Cell key={entry.status} fill={STATUS_COLORS[index % STATUS_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {distribution.map((entry, index) => (
                    <div key={entry.status} className="flex items-center gap-2 text-[11px]">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: STATUS_COLORS[index % STATUS_COLORS.length] }} />
                      <span className="text-ink-soft">
                        {entry.status.charAt(0) + entry.status.slice(1).toLowerCase()}
                      </span>
                      <span className="ml-auto font-semibold text-ink">{entry.count}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader
            icon={CalendarRange}
            title="Daily visitors & average wait"
            description="Unique customers and average wait minutes for each day in the selected range."
          />
          <CardBody>
            {loading ? (
              <div className="skeleton h-[240px] w-full" />
            ) : !series.length ? (
              <div className="flex h-[240px] items-center justify-center text-xs text-ink-soft">
                No daily activity in this period.
              </div>
            ) : (
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={series} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="anVisitors" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.22} />
                        <stop offset="100%" stopColor="#f59e0b" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 10, fill: '#667085' }}
                      minTickGap={20}
                    />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#667085' }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Area
                      type="monotone"
                      dataKey="visitors"
                      name="Unique visitors"
                      stroke="#d97706"
                      strokeWidth={2}
                      fill="url(#anVisitors)"
                    />
                    <Area
                      type="monotone"
                      dataKey="avgWaitMinutes"
                      name="Avg wait (min)"
                      stroke="#2548e8"
                      strokeWidth={2}
                      fill="transparent"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            icon={Star}
            title="Customer feedback"
            description={`Ratings collected in the last ${range} days.`}
          />
          <CardBody>
            {loading ? (
              <div className="skeleton h-[220px] w-full" />
            ) : (
              <>
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <p className="text-4xl font-semibold leading-none tracking-[-0.04em] text-navy-900">
                      {feedback.total ? Number(feedback.averageRating).toFixed(1) : '—'}
                    </p>
                    <p className="mt-1.5 text-[11px] text-ink-soft">out of 5 stars</p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-semibold text-navy-900">{feedback.total ?? 0}</p>
                    <p className="text-[11px] text-ink-soft">reviews submitted</p>
                  </div>
                </div>
                <div className="mt-5 space-y-2.5">
                  {feedbackDistribution.map((entry) => (
                    <div key={entry.rating} className="flex items-center gap-2.5">
                      <span className="flex w-8 items-center gap-1 text-[11px] font-semibold text-ink-muted">
                        {entry.rating}
                        <Star className="h-3 w-3 fill-amber-400 text-amber-500" aria-hidden="true" />
                      </span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-amber-400"
                          style={{ width: `${Math.round((entry.count / feedbackMax) * 100)}%` }}
                        />
                      </div>
                      <span className="w-7 text-right text-[11px] font-semibold text-ink-muted">{entry.count}</span>
                    </div>
                  ))}
                </div>
                {!feedback.total && (
                  <p className="mt-4 flex items-center gap-2 rounded-xl bg-surface-50 px-3 py-2.5 text-[11px] text-ink-soft">
                    <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                    No feedback submitted in this period yet.
                  </p>
                )}
              </>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader icon={BarChart3} title="Demand by service" description="Total tokens generated per service." />
          <CardBody>
            {loading ? (
              <div className="skeleton h-[260px] w-full" />
            ) : !breakdown.length ? (
              <div className="flex h-[260px] items-center justify-center text-xs text-ink-soft">
                No service activity in this period.
              </div>
            ) : (
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={breakdown} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" vertical={false} />
                    <XAxis dataKey="prefix" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#667085' }} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#667085' }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="total" name="Generated" fill="#2548e8" radius={[6, 6, 0, 0]} barSize={26} />
                    <Bar dataKey="completed" name="Completed" fill="#10b981" radius={[6, 6, 0, 0]} barSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            icon={Clock3}
            title="Peak hours"
            description={
              data?.busiestHour
                ? `Tokens generated by hour of day · busiest hour ${data.busiestHour}.`
                : 'When tokens are generated during the day.'
            }
          />
          <CardBody>
            {loading ? (
              <div className="skeleton h-[260px] w-full" />
            ) : !peakHours.length ? (
              <div className="flex h-[260px] items-center justify-center text-xs text-ink-soft">
                No hourly activity in this period.
              </div>
            ) : (
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={peakHours} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f8" vertical={false} />
                    <XAxis
                      dataKey="hour"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 9, fill: '#667085' }}
                      interval={3}
                    />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#667085' }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="count" name="Tokens" fill="#93b4ff" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          icon={UsersRound}
          title="Staff performance"
          description={`Tokens called, completed and average handling time per staff member in the last ${range} days.`}
        />
        <CardBody className="p-0 sm:p-0">
          <DataTable
            columns={staffColumns}
            rows={staffPerformance}
            loading={loading}
            rowKey={(row) => row.staffId}
            emptyTitle="No staff accounts"
            emptyDescription="Staff accounts will appear here with their service outcomes."
            className="rounded-none border-0 shadow-none"
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          icon={CheckCircle2}
          title="Service performance"
          description={`Token totals, wait times and handling times for the last ${range} days.`}
        />
        <CardBody className="p-0 sm:p-0">
          <DataTable
            columns={columns}
            rows={breakdown}
            loading={loading}
            rowKey={(row) => row.serviceId}
            emptyTitle="No service activity"
            emptyDescription="Once tokens are generated in this period, service performance will appear here."
            className="rounded-none border-0 shadow-none"
          />
        </CardBody>
      </Card>
    </div>
  );
}

function formatPercent(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? `${numeric}%` : '—';
}

function PeriodMetric({ label, value, loading }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-surface-25 px-3 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-soft">{label}</p>
      {loading ? (
        <div className="mt-1.5 h-5 w-12 skeleton" />
      ) : (
        <p className="mt-1 text-xl font-semibold leading-none tracking-[-0.03em] text-navy-900">{value}</p>
      )}
    </div>
  );
}
