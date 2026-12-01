import { useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Clock3,
  Gauge,
  Layers3,
  RefreshCw,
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
  const series = data?.series || [];
  const breakdown = data?.serviceBreakdown || [];
  const distribution = (data?.statusDistribution || []).filter((entry) => entry.count > 0);
  const peakHours = (data?.peakHours || []).filter((entry) => entry.count > 0);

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
      key: 'avg',
      label: 'Avg service',
      render: (row) => <span className="text-[12px] text-ink-muted">{formatMinutes(row.avgServiceMinutes)}</span>,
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
          <CardHeader icon={Clock3} title="Peak hours" description="When tokens are generated during the day." />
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
          icon={CheckCircle2}
          title="Service performance"
          description={`Token totals and handling times for the last ${range} days.`}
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
