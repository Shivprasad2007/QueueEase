import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Layers3,
  RefreshCw,
  Search,
  Ticket,
  Timer,
  TriangleAlert,
  UsersRound,
} from 'lucide-react';
import { Card } from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { Alert, EmptyState, LiveDot, PageHeader } from '../../components/ui/Common.jsx';
import TokenDetailModal from '../../components/domain/TokenDetailModal.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import { useLiveData } from '../../hooks/useLiveData.js';
import { formatMinutes, statusMeta } from '../../lib/format.js';

export default function CustomerServicesPage() {
  const toast = useToast();
  const { connected } = useSocket();
  const [search, setSearch] = useState('');
  const [selectedService, setSelectedService] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [generatedTokenId, setGeneratedTokenId] = useState(null);

  const loader = async () => {
    const [servicesResponse, overviewResponse] = await Promise.all([
      api.get('/customer/services'),
      api.get('/customer/overview'),
    ]);
    return {
      services: servicesResponse.data.data.services,
      activeTokens: overviewResponse.data.data.activeTokens,
    };
  };
  const { data, loading, refreshing, error, refresh, reload } = useLiveData(loader, []);

  const services = useMemo(() => data?.services || [], [data]);
  const activeByService = useMemo(() => {
    const map = new Map();
    for (const token of data?.activeTokens || []) {
      if (!map.has(token.service.id)) map.set(token.service.id, token);
    }
    return map;
  }, [data]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return services;
    return services.filter(
      (service) =>
        service.name.toLowerCase().includes(term) ||
        service.description.toLowerCase().includes(term) ||
        service.prefix.toLowerCase().includes(term),
    );
  }, [services, search]);

  async function handleGenerate() {
    if (!selectedService) return;
    setGenerating(true);
    try {
      const response = await api.post('/customer/tokens', { serviceId: selectedService.id });
      toast.success('Token generated', response.data.message);
      setSelectedService(null);
      setGeneratedTokenId(response.data.data.token.id);
      reload();
    } catch (generateError) {
      toast.error('Could not generate token', getErrorMessage(generateError));
    } finally {
      setGenerating(false);
    }
  }

  const queueOpen = selectedService
    ? !['PAUSED', 'CLOSED'].includes(selectedService.queue.status)
    : false;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Digital tokens"
        title="Choose a service"
        description="Live queue counts and estimated waits are calculated from today’s actual service data."
        actions={
          <>
            <div className="hidden rounded-full border border-slate-200 bg-white px-2.5 py-1.5 sm:block">
              <LiveDot connected={connected} />
            </div>
            <Button variant="secondary" onClick={refresh} loading={refreshing}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </>
        }
      />

      {error && (
        <Alert variant="error" icon={TriangleAlert} title="Could not load services">
          {getErrorMessage(error)}
        </Alert>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search services by name or code…"
            className="input pl-10"
            aria-label="Search services"
          />
        </div>
        <p className="text-xs text-ink-soft">
          {filtered.length} {filtered.length === 1 ? 'service' : 'services'} available today
        </p>
      </div>

      {loading && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="card h-64 p-5">
              <div className="skeleton h-10 w-10" />
              <div className="mt-4 skeleton h-5 w-2/3" />
              <div className="mt-2 skeleton h-4 w-full" />
              <div className="mt-2 skeleton h-4 w-4/5" />
              <div className="mt-6 skeleton h-10 w-full" />
            </div>
          ))}
        </div>
      )}

      {!loading && !filtered.length && (
        <Card>
          <EmptyState
            icon={Layers3}
            title="No services match your search"
            description="Try a different service name or clear the search to see everything available."
            action={
              <Button variant="secondary" size="sm" onClick={() => setSearch('')}>
                Clear search
              </Button>
            }
          />
        </Card>
      )}

      {!loading && filtered.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((service) => {
            const activeToken = activeByService.get(service.id);
            const paused = ['PAUSED', 'CLOSED'].includes(service.queue.status);
            const notOpened = service.queue.status === 'NOT_OPENED';
            return (
              <Card key={service.id} className="card-hover flex flex-col overflow-hidden">
                <div className="flex items-start justify-between gap-3 px-5 pt-5">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-50 text-[11px] font-bold tracking-wide text-navy-800">
                    {service.prefix}
                  </span>
                  <div className="flex flex-col items-end gap-1.5">
                    <StatusBadge status={service.queue.status} />
                    {activeToken && (
                      <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-royal-700">
                        Token {activeToken.label} active
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-1 flex-col px-5 pb-5 pt-4">
                  <h2 className="text-base font-semibold tracking-[-0.01em] text-navy-900">
                    {service.name}
                  </h2>
                  <p className="mt-1 line-clamp-2 text-[13px] leading-5 text-ink-soft">
                    {service.description}
                  </p>

                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <Metric icon={UsersRound} label="Waiting" value={service.queue.waitingCount} />
                    <Metric icon={Timer} label="Est. wait" value={formatMinutes(service.queue.estimatedWaitMinutes)} />
                    <Metric icon={Clock3} label="Avg service" value={formatMinutes(service.avgServiceMinutes)} />
                    <Metric icon={CheckCircle2} label="Done today" value={service.queue.completedToday} />
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-xl bg-surface-50 px-3 py-2.5 text-[11px]">
                    <span className="text-ink-soft">
                      {service.queue.nowServing ? (
                        <>
                          Now serving{' '}
                          <span className="font-semibold text-ink">{service.queue.nowServing}</span>
                        </>
                      ) : notOpened ? (
                        'Queue opens with the first token'
                      ) : (
                        'No token at a counter yet'
                      )}
                    </span>
                    <span className="font-medium text-ink-soft">
                      {service.openCounters} {service.openCounters === 1 ? 'counter' : 'counters'} open
                    </span>
                  </div>

                  <div className="mt-4">
                    {activeToken ? (
                      <div className="flex items-center gap-2 rounded-xl border border-royal-200 bg-royal-50 px-3 py-2.5 text-[12px] text-royal-900">
                        <Ticket className="h-4 w-4 shrink-0" />
                        You already hold token {activeToken.label} for this service.
                      </div>
                    ) : (
                      <Button
                        className="w-full"
                        onClick={() => setSelectedService(service)}
                        disabled={paused}
                        title={paused ? 'This queue is not accepting new tokens.' : undefined}
                      >
                        {paused
                          ? `Queue ${service.queue.status.toLowerCase()}`
                          : 'Generate token'}
                        {!paused && <ArrowRight className="h-4 w-4" />}
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(selectedService)}
        onClose={() => (generating ? null : setSelectedService(null))}
        title="Confirm your token"
        description="Review the service and queue before generating your digital token."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSelectedService(null)} disabled={generating}>
              Cancel
            </Button>
            <Button onClick={handleGenerate} loading={generating} disabled={!queueOpen}>
              <Ticket className="h-4 w-4" /> Generate token
            </Button>
          </>
        }
      >
        {selectedService && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-surface-25 p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-[11px] font-bold text-white">
                  {selectedService.prefix}
                </span>
                <div>
                  <p className="text-sm font-semibold text-navy-900">{selectedService.name}</p>
                  <p className="text-[11px] text-ink-soft">Average handling {formatMinutes(selectedService.avgServiceMinutes)}</p>
                </div>
              </div>
              <dl className="mt-4 space-y-2 border-t border-slate-200 pt-3 text-[13px]">
                <div className="flex justify-between">
                  <dt className="text-ink-soft">People waiting</dt>
                  <dd className="font-semibold text-ink">{selectedService.queue.waitingCount}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-soft">Estimated wait</dt>
                  <dd className="font-semibold text-ink">
                    {formatMinutes(selectedService.queue.estimatedWaitMinutes)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-soft">Queue status</dt>
                  <dd className={statusMeta(selectedService.queue.status).accent}>
                    {statusMeta(selectedService.queue.status).label}
                  </dd>
                </div>
              </dl>
            </div>
            <Alert variant="info" icon={Ticket} title="One active token per service">
              Your new token will be added to the live queue immediately. You can cancel it from
              your dashboard while it is still waiting.
            </Alert>
          </div>
        )}
      </Modal>

      <TokenDetailModal
        open={Boolean(generatedTokenId)}
        tokenId={generatedTokenId}
        onClose={() => setGeneratedTokenId(null)}
        onChanged={reload}
      />
    </div>
  );
}

function Metric({ icon: Icon, label, value }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-white px-2.5 py-2">
      <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-faint">
        <Icon className="h-3 w-3" /> {label}
      </p>
      <p className="mt-1 truncate text-[13px] font-semibold text-ink">{value}</p>
    </div>
  );
}
