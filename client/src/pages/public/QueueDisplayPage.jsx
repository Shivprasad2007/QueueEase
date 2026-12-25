import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  ArrowLeft,
  Clock3,
  Layers3,
  MonitorPlay,
  RefreshCw,
  UsersRound,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import { Alert } from '../../components/ui/Common.jsx';
import Logo from '../../components/layout/Logo.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { useAppConfig } from '../../context/AppConfigContext.jsx';
import { cn, formatTime } from '../../lib/format.js';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined;
const FALLBACK_POLL_MS = 15000;

function displaySocketUrl() {
  const base = SOCKET_URL ? SOCKET_URL.replace(/\/+$/, '') : '';
  return `${base}/public-display`;
}

export default function QueueDisplayPage() {
  const { systemName } = useAppConfig();
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const activeRef = useRef(true);

  const applySnapshot = useCallback((next) => {
    if (!next) return;
    setSnapshot(next);
    setLastUpdated(new Date());
    setError('');
  }, []);

  const loadSnapshot = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const response = await api.get('/public/queue-display');
        if (!activeRef.current) return;
        applySnapshot(response.data.data.snapshot);
      } catch (loadError) {
        if (activeRef.current) setError(getErrorMessage(loadError, 'Unable to load the live queue.'));
      } finally {
        if (activeRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [applySnapshot],
  );

  useEffect(() => {
    activeRef.current = true;
    loadSnapshot();

    const socket = io(displaySocketUrl(), {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
    });

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));
    socket.on('queue:snapshot', (payload) => applySnapshot(payload?.snapshot));
    socket.on('queue:update', (payload) => {
      if (payload?.snapshot) applySnapshot(payload.snapshot);
      else loadSnapshot({ silent: true });
    });
    socket.on('queue:unavailable', () => {
      setError('Queue updates are temporarily unavailable. Retrying…');
    });

    const poll = setInterval(() => {
      if (!socket.connected && document.visibilityState === 'visible') {
        loadSnapshot({ silent: true });
      }
    }, FALLBACK_POLL_MS);

    return () => {
      activeRef.current = false;
      clearInterval(poll);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [applySnapshot, loadSnapshot]);

  const services = useMemo(() => snapshot?.services || [], [snapshot]);
  const totals = useMemo(
    () =>
      services.reduce(
        (accumulator, service) => ({
          waiting: accumulator.waiting + Number(service.waitingCount || 0),
          serving: accumulator.serving + (service.nowServing?.length || 0),
          completed: accumulator.completed + Number(service.completedToday || 0),
        }),
        { waiting: 0, serving: 0, completed: 0 },
      ),
    [services],
  );

  return (
    <div className="min-h-screen bg-navy-950 text-white">
      <header className="border-b border-white/10 bg-navy-950/95">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Logo variant="light" />
            <span className="hidden h-8 w-px bg-white/15 sm:block" aria-hidden="true" />
            <div className="hidden sm:block">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-navy-300/70">
                Public display board
              </p>
              <p className="text-[13px] font-medium text-navy-100/80">{systemName}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold',
                connected
                  ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                  : 'border-amber-400/30 bg-amber-400/10 text-amber-200',
              )}
              role="status"
              aria-live="polite"
            >
              {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {connected ? 'Live' : 'Reconnecting'}
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => loadSnapshot({ silent: true })}
              loading={refreshing}
              className="border-white/15 bg-white/5 text-white shadow-none hover:border-white/25 hover:bg-white/10"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
            <Link
              to="/"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-[13px] font-semibold text-white transition hover:bg-white/10"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Home
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-royal-300">
              Live waiting area
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-[-0.03em] text-white sm:text-4xl">
              Now serving
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-navy-200/75">
              Watch this board for your token number. When your token appears under a counter, please
              proceed to that counter with your QR code.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <DisplayTotal icon={UsersRound} label="Waiting" value={totals.waiting} tone="amber" />
            <DisplayTotal icon={MonitorPlay} label="At counter" value={totals.serving} tone="royal" />
            <DisplayTotal icon={Clock3} label="Completed" value={totals.completed} tone="emerald" />
          </div>
        </div>

        {error && (
          <Alert variant="warning" className="mt-6 border-amber-400/30 bg-amber-400/10 text-amber-100">
            {error}
          </Alert>
        )}

        {loading && !snapshot && (
          <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3" aria-label="Loading queue display">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-80 animate-pulse rounded-3xl border border-white/10 bg-white/[0.04]" />
            ))}
          </div>
        )}

        {!loading && !error && snapshot && services.length === 0 && (
          <div className="mt-10 rounded-3xl border border-dashed border-white/15 bg-white/[0.03] px-6 py-16 text-center">
            <Layers3 className="mx-auto h-8 w-8 text-navy-300" aria-hidden="true" />
            <h2 className="mt-4 text-lg font-semibold text-white">No active services</h2>
            <p className="mt-1 text-sm text-navy-200/70">
              Queue information will appear here once services are available.
            </p>
          </div>
        )}

        {services.length > 0 && (
          <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {services.map((service) => (
              <ServiceLane key={service.id} service={service} />
            ))}
          </div>
        )}

        <footer className="mt-10 flex flex-col gap-2 border-t border-white/10 pt-5 text-[11px] text-navy-300/60 sm:flex-row sm:items-center sm:justify-between">
          <span>Token numbers only — no customer information is shown on this board.</span>
          <span>
            {lastUpdated ? `Updated ${formatTime(lastUpdated)}` : 'Connecting to live updates…'}
          </span>
        </footer>
      </main>
    </div>
  );
}

function DisplayTotal({ icon: Icon, label, value, tone }) {
  const tones = {
    amber: 'bg-amber-400/10 text-amber-300',
    royal: 'bg-royal-400/15 text-royal-200',
    emerald: 'bg-emerald-400/10 text-emerald-300',
  };
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5 sm:px-4 sm:py-3">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-navy-300/70">
        <span className={cn('flex h-6 w-6 items-center justify-center rounded-lg', tones[tone])}>
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <span className="hidden sm:inline">{label}</span>
      </div>
      <p className="mt-1.5 text-2xl font-semibold leading-none tracking-[-0.03em] text-white">{value}</p>
    </div>
  );
}

function ServiceLane({ service }) {
  const serving = service.nowServing || [];
  const nextTokens = service.nextTokens || [];
  const counters = service.counters || [];
  const isClosed = !['OPEN', 'PAUSED'].includes(service.queueStatus);

  return (
    <section
      className={cn(
        'flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-white/[0.045] shadow-2xl shadow-navy-950/40',
        isClosed && 'opacity-80',
      )}
      aria-label={`${service.name} queue`}
    >
      <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="flex h-7 min-w-7 items-center justify-center rounded-lg bg-royal-500/20 px-2 text-[10px] font-bold text-royal-200">
              {service.prefix}
            </span>
            <h2 className="truncate text-base font-semibold text-white">{service.name}</h2>
          </div>
          <p className="mt-1 text-[11px] text-navy-300/65">
            {service.waitingCount} waiting · {service.completedToday} completed today
          </p>
        </div>
        <StatusBadge status={service.queueStatus} pulse={service.queueStatus === 'OPEN'} />
      </div>

      <div className="flex-1 px-5 py-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-navy-300/60">
          Currently serving
        </p>
        {serving.length ? (
          <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
            {serving.map((entry) => (
              <div
                key={`${entry.label}-${entry.counterName}`}
                className="rounded-2xl border border-royal-400/25 bg-royal-500/15 px-4 py-3"
              >
                <p className="text-3xl font-bold leading-none tracking-[-0.02em] text-white sm:text-4xl">
                  {entry.label}
                </p>
                <p className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-royal-100">
                  <MonitorPlay className="h-3.5 w-3.5" aria-hidden="true" />
                  {entry.counterName}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-2.5 rounded-2xl border border-dashed border-white/15 px-4 py-5 text-center text-sm text-navy-200/65">
            {isClosed ? 'Queue is not serving right now.' : 'No token is being served right now.'}
          </div>
        )}

        <div className="mt-5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-navy-300/60">
            Next up
          </p>
          {nextTokens.length ? (
            <ol className="mt-2.5 flex flex-wrap gap-2">
              {nextTokens.map((entry) => (
                <li
                  key={`${entry.label}-${entry.position}`}
                  className="rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-center"
                >
                  <span className="block text-sm font-semibold text-white">{entry.label}</span>
                  <span className="block text-[10px] text-navy-300/60">#{entry.position}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-2 text-[12px] text-navy-200/60">No tokens waiting.</p>
          )}
          {service.waitingCount > nextTokens.length && (
            <p className="mt-2 text-[11px] text-navy-300/60">
              +{service.waitingCount - nextTokens.length} more waiting
            </p>
          )}
        </div>

        {counters.length > 0 && (
          <div className="mt-5 border-t border-white/10 pt-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-navy-300/60">
              Counters
            </p>
            <ul className="mt-2 grid gap-1.5">
              {counters.map((counter) => (
                <li
                  key={counter.name}
                  className="flex items-center justify-between gap-2 text-[12px] text-navy-100/80"
                >
                  <span className="truncate">{counter.name}</span>
                  <span className="flex items-center gap-1.5 text-[11px] text-navy-300/70">
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        counter.currentToken
                          ? 'bg-royal-400'
                          : counter.isAvailable
                            ? 'bg-emerald-400'
                            : 'bg-slate-500',
                      )}
                      aria-hidden="true"
                    />
                    {counter.currentToken || (counter.isAvailable ? 'Open' : 'Unavailable')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
