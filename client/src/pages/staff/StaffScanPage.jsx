import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  MonitorCog,
  QrCode,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '../../components/ui/Card.jsx';
import Button, { buttonStyles } from '../../components/ui/Button.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { Alert, EmptyState, PageHeader, Spinner } from '../../components/ui/Common.jsx';
import QRScanner from '../../components/staff/QRScanner.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { useLiveData } from '../../hooks/useLiveData.js';

export default function StaffScanPage() {
  const loader = () => api.get('/staff/overview').then((response) => response.data.data);
  const { data, loading, refreshing, error, refresh } = useLiveData(loader, []);

  const counters = data?.counters || [];
  const totals = data?.totals || {};
  const serviceCount = new Set(counters.map((counter) => counter.service.id)).size;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Staff tools"
        title="Scan QR"
        description="Verify a customer’s QR token using the camera or a pasted QR reference. Only tokens for services supported by your assigned counters can be verified."
        actions={
          <>
            <Button variant="secondary" onClick={refresh} loading={refreshing}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Link
              to="/app/staff/dashboard"
              className={buttonStyles('primary', 'md')}
            >
              <ArrowLeft className="h-4 w-4" /> Queue workspace
            </Link>
          </>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Assigned counters unavailable">
          {getErrorMessage(error)}
        </Alert>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
        <Card>
          <CardHeader
            icon={QrCode}
            title="QR scanner"
            description="Scan with the camera, or use manual entry if the camera is unavailable."
          />
          <CardBody>
            <QRScanner onScan={() => refresh()} />
          </CardBody>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader
              icon={ShieldCheck}
              title="Assigned access"
              description="Tokens for these services can be verified by your staff account."
            />
            <CardBody>
              {loading && !data && (
                <div className="flex flex-col items-center gap-2 py-8">
                  <Spinner className="h-5 w-5" />
                  <p className="text-[11px] text-ink-soft">Loading assigned counters…</p>
                </div>
              )}

              {!loading && !counters.length && (
                <EmptyState
                  icon={MonitorCog}
                  title="No counters assigned"
                  description="Ask an administrator to assign you to a counter before scanning customer tokens."
                />
              )}

              {counters.length > 0 && (
                <>
                  <p className="text-[12px] leading-5 text-ink-soft">
                    {totals.counters ?? counters.length}{' '}
                    {(totals.counters ?? counters.length) === 1 ? 'counter' : 'counters'}{' '}
                    across {serviceCount} {serviceCount === 1 ? 'service' : 'services'}.
                  </p>
                  <ul className="mt-3 space-y-2">
                    {counters.map((counter) => {
                      const active = counter.isAvailable && counter.isActive;
                      return (
                        <li
                          key={counter.id}
                          className="rounded-xl border border-slate-200 bg-surface-25 px-3 py-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[13px] font-semibold text-ink">
                              {counter.name}
                            </p>
                            <StatusBadge status={active ? 'OPEN' : 'CLOSED'} />
                          </div>
                          <p className="mt-0.5 text-[11px] text-ink-soft">
                            {counter.service.name}
                            {counter.isActive ? '' : ' · inactive'}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </CardBody>
          </Card>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-soft">
              <QrCode className="h-3.5 w-3.5" /> Scanner guidance
            </div>
            <ul className="mt-3 space-y-2 text-[12px] leading-5 text-ink-soft">
              <li>Only tokens for your assigned counters and services can be verified.</li>
              <li>A token can be verified successfully once; duplicate scans are blocked.</li>
              <li>Expired QR codes must be regenerated by the customer before scanning.</li>
              <li>
                Successful verifications and rejected attempts for valid QR references are
                recorded against your staff account. Malformed or expired codes are rejected
                before audit logging.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
