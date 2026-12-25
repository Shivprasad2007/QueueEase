import { useMemo, useState } from 'react';
import {
  CalendarRange,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  MessageSquareText,
  RefreshCw,
  Ticket,
  TriangleAlert,
  UsersRound,
  BriefcaseBusiness,
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Alert, PageHeader } from '../../components/ui/Common.jsx';
import { downloadFile, getErrorMessage } from '../../lib/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { addDays, formatDate, toInputDate } from '../../lib/format.js';

const REPORTS = [
  {
    type: 'tokens',
    title: 'Token activity',
    description: 'Every token with customer, service, status, timestamps, counter and staff member.',
    icon: Ticket,
    dated: true,
    columns: 'Token, service, customer, status, generated, called, completed, counter, served by',
  },
  {
    type: 'services',
    title: 'Service performance',
    description: 'Totals, outcomes and average handling time grouped by service.',
    icon: FileSpreadsheet,
    dated: true,
    columns: 'Service, prefix, total tokens, completed, cancelled, skipped, waiting, avg minutes',
  },
  {
    type: 'customers',
    title: 'Customer register',
    description: 'Customer accounts, contact details, registration date and lifetime token counts.',
    icon: UsersRound,
    dated: false,
    columns: 'Customer, email, phone, status, total tokens, last token, registered',
  },
  {
    type: 'staff',
    title: 'Staff register',
    description: 'Staff accounts, assigned counters and service volume handled.',
    icon: BriefcaseBusiness,
    dated: false,
    columns: 'Staff, email, phone, status, counters, tokens called, completed',
  },
  {
    type: 'feedback',
    title: 'Customer feedback',
    description: 'Star ratings and optional comments submitted for completed tokens.',
    icon: MessageSquareText,
    dated: true,
    columns: 'Token, service, customer, email, rating, comment, submitted at',
  },
  {
    type: 'staff-performance',
    title: 'Staff performance',
    description: 'Tokens called, completed, skipped and average service time per staff member.',
    icon: BriefcaseBusiness,
    dated: true,
    columns: 'Staff, tokens called, completed, skipped, avg service minutes, completion %',
  },
  {
    type: 'daily-summary',
    title: 'Daily summary',
    description: 'Generated, completed, cancelled, skipped, wait and visitor totals per day.',
    icon: CalendarRange,
    dated: true,
    columns: 'Date, generated, completed, cancelled, skipped, avg wait, avg service, unique visitors',
  },
];

export default function AdminReportsPage() {
  const toast = useToast();
  const [selected, setSelected] = useState('tokens');
  const [from, setFrom] = useState(() => toInputDate(addDays(new Date(), -29)));
  const [to, setTo] = useState(() => toInputDate(new Date()));
  const [downloading, setDownloading] = useState(false);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');

  const activeReport = REPORTS.find((report) => report.type === selected);
  const rangeInvalid = Boolean(activeReport?.dated && from && to && from > to);

  const dateLabel = useMemo(() => {
    if (!activeReport?.dated) return 'All records (date range not applied)';
    if (from && to) return `${formatDate(from)} → ${formatDate(to)}`;
    if (from) return `From ${formatDate(from)}`;
    if (to) return `Until ${formatDate(to)}`;
    return 'All dates';
  }, [activeReport, from, to]);

  function applyPreset(days) {
    setTo(toInputDate(new Date()));
    setFrom(toInputDate(addDays(new Date(), -(days - 1))));
  }

  async function handleDownload() {
    if (rangeInvalid) {
      setError('The start date must be on or before the end date.');
      return;
    }
    setDownloading(true);
    setError('');
    try {
      const filename = await downloadFile('/admin/reports/export', {
        type: selected,
        ...(activeReport.dated && from ? { from } : {}),
        ...(activeReport.dated && to ? { to } : {}),
      });
      toast.success('Report downloaded', `${filename} has been saved to your downloads.`);
      setHistory((current) =>
        [
          {
            filename,
            type: activeReport.title,
            range: dateLabel,
            at: new Date().toISOString(),
          },
          ...current,
        ].slice(0, 5),
      );
    } catch (downloadError) {
      setError(getErrorMessage(downloadError, 'The report could not be generated.'));
      toast.error('Download failed', getErrorMessage(downloadError));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Exports"
        title="Reports"
        description="Download reliable CSV extracts for analysis, audits and project documentation."
        actions={
          <Button onClick={handleDownload} loading={downloading} disabled={rangeInvalid || !selected}>
            <Download className="h-4 w-4" /> Download CSV
          </Button>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Report error" onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {REPORTS.map((report) => {
          const Icon = report.icon;
          const active = selected === report.type;
          return (
            <button
              key={report.type}
              type="button"
              onClick={() => setSelected(report.type)}
              className={`rounded-2xl border p-5 text-left transition ${
                active
                  ? 'border-royal-300 bg-royal-50 shadow-card ring-2 ring-royal-100'
                  : 'border-slate-200 bg-white hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-soft'
              }`}
              aria-pressed={active}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                    active ? 'bg-royal-600 text-white' : 'bg-navy-50 text-navy-800'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                {active && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 text-[10px] font-semibold text-royal-700">
                    <CheckCircle2 className="h-3 w-3" /> Selected
                  </span>
                )}
              </div>
              <p className={`mt-3 text-sm font-semibold ${active ? 'text-royal-900' : 'text-navy-900'}`}>
                {report.title}
              </p>
              <p className="mt-1 text-[12px] leading-5 text-ink-soft">{report.description}</p>
              <p className="mt-2 text-[10px] font-medium uppercase tracking-[0.06em] text-ink-faint">
                {report.dated ? 'Date filtered' : 'All-time register'}
              </p>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader
            icon={CalendarRange}
            title="Report configuration"
            description="Choose the period and download a UTF-8 CSV that opens cleanly in Excel."
          />
          <CardBody className="space-y-5">
            <div>
              <p className="text-[13px] font-semibold text-ink">Selected report</p>
              <div className="mt-2 flex items-start gap-3 rounded-xl border border-slate-200 bg-surface-25 p-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-royal-700 shadow-sm">
                  <FileText className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-ink">{activeReport.title}</p>
                  <p className="mt-0.5 text-[11px] leading-5 text-ink-soft">{activeReport.columns}</p>
                </div>
              </div>
            </div>

            {activeReport.dated ? (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="From date"
                    type="date"
                    value={from}
                    max={to || undefined}
                    onChange={(event) => {
                      setFrom(event.target.value);
                      setError('');
                    }}
                  />
                  <Input
                    label="To date"
                    type="date"
                    value={to}
                    min={from || undefined}
                    onChange={(event) => {
                      setTo(event.target.value);
                      setError('');
                    }}
                    error={rangeInvalid ? 'End date must be after the start date.' : undefined}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    ['Today', 1],
                    ['7 days', 7],
                    ['30 days', 30],
                    ['90 days', 90],
                  ].map(([label, days]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        applyPreset(days);
                        setError('');
                      }}
                      className="filter-chip"
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setFrom('');
                      setTo('');
                      setError('');
                    }}
                    className="filter-chip"
                  >
                    All dates
                  </button>
                </div>
                <p className="text-[11px] text-ink-soft">Selected period: {dateLabel}</p>
              </div>
            ) : (
              <Alert variant="info" icon={FileText} title="All-time export">
                This register is not date filtered. It includes every matching record available in
                the database.
              </Alert>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
              <Button onClick={handleDownload} loading={downloading} disabled={rangeInvalid}>
                <Download className="h-4 w-4" /> Download {activeReport.title}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setSelected('tokens');
                  applyPreset(7);
                }}
              >
                <RefreshCw className="h-4 w-4" /> Reset
              </Button>
            </div>
          </CardBody>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader
              icon={FileSpreadsheet}
              title="What is included"
              description="Reports are generated from live, parameterised SQL queries."
            />
            <CardBody className="space-y-3">
              <InfoRow label="Format" value="CSV · UTF-8 with BOM" />
              <InfoRow label="Delimiter" value="Comma separated, quoted where needed" />
              <InfoRow label="File name" value={`queueease-${selected}.csv`} />
              <InfoRow label="Period" value={dateLabel} />
              <InfoRow label="Security" value="Administrator only · JWT protected" />
            </CardBody>
          </Card>

          <Card>
            <CardHeader icon={Download} title="This session" description="Reports downloaded from this page." />
            <CardBody className="pt-1">
              {!history.length ? (
                <p className="py-6 text-center text-xs text-ink-soft">
                  No downloads yet. Your exports will be listed here.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {history.map((item) => (
                    <div key={`${item.filename}-${item.at}`} className="flex items-start gap-2.5 py-3">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                        <FileSpreadsheet className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-semibold text-ink">{item.filename}</p>
                        <p className="text-[10px] text-ink-soft">
                          {item.type} · {item.range}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2.5 last:border-0 last:pb-0">
      <span className="text-[12px] text-ink-soft">{label}</span>
      <span className="text-right text-[12px] font-medium text-ink">{value}</span>
    </div>
  );
}
