import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  BellRing,
  BriefcaseBusiness,
  Clock3,
  Headphones,
  LayoutDashboard,
  ListOrdered,
  MonitorSmartphone,
  ShieldCheck,
  Sparkles,
  Ticket,
  UsersRound,
  Wifi,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAppConfig } from '../../context/AppConfigContext.jsx';
import { buttonStyles } from '../../components/ui/Button.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { formatMinutes } from '../../lib/format.js';
import { roleHome } from '../../lib/navigation.js';

const serviceIcons = [Headphones, UsersRound, Ticket, MonitorSmartphone];

export default function LandingPage() {
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const { systemName } = useAppConfig();

  useEffect(() => {
    let active = true;
    api
      .get('/public/services')
      .then((response) => {
        if (active) setServices(response.data.data.services);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const live = useMemo(() => {
    const waiting = services.reduce((sum, service) => sum + service.queue.waitingCount, 0);
    const openCounters = services.reduce((sum, service) => sum + service.openCounters, 0);
    return { waiting, openCounters };
  }, [services]);

  const primaryTo = user
    ? user.role === 'CUSTOMER'
      ? '/app/customer/services'
      : roleHome[user.role]
    : '/register';
  const primaryLabel = user ? 'Open dashboard' : 'Get your token';

  return (
    <>
      <section className="relative overflow-hidden border-b border-slate-200/70 bg-white">
        <div className="absolute inset-0 bg-radial-fade" aria-hidden="true" />
        <div className="absolute inset-x-0 top-0 h-[520px] bg-grid opacity-60 mask-fade-bottom" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-7xl gap-12 px-4 pb-20 pt-16 sm:px-6 lg:grid-cols-[1.02fr_0.98fr] lg:items-center lg:px-8 lg:pb-24 lg:pt-20">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-royal-200 bg-royal-50/80 px-3 py-1.5 text-[11px] font-semibold text-royal-700">
              <Sparkles className="h-3.5 w-3.5" />
              Digital token generation &amp; live queues
            </div>
            <h1 className="mt-6 text-balance text-[42px] font-semibold leading-[1.05] tracking-[-0.045em] text-navy-900 sm:text-[56px] lg:text-[64px]">
              Skip the wait.
              <br />
              <span className="text-royal-600">Not the service.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-ink-soft sm:text-lg">
              {systemName} turns the physical queue into a clear digital experience. Take a token,
              follow your position live, and arrive exactly when it is your turn.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to={primaryTo} className={buttonStyles('primary', 'lg', 'shadow-soft')}>
                {primaryLabel}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/#services" className={buttonStyles('secondary', 'lg')}>
                <ListOrdered className="h-4 w-4" />
                View live queues
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-xs text-ink-soft">
              <span className="inline-flex items-center gap-1.5">
                <BadgeCheck className="h-4 w-4 text-emerald-600" /> One active token per service
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Wifi className="h-4 w-4 text-royal-600" /> Real-time updates
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-navy-600" /> Role-secured access
              </span>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[520px] lg:mx-0">
            <div className="absolute -inset-4 rounded-[36px] bg-royal-600/5 blur-2xl" aria-hidden="true" />
            <div className="relative rounded-3xl border border-slate-200 bg-white p-3 shadow-pop">
              <div className="rounded-2xl bg-navy-950 p-5 text-white">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-navy-300">
                      Live queue board
                    </p>
                    <p className="mt-1 text-sm font-semibold">Today’s service desks</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
                    <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-emerald-400" />
                    Live
                  </span>
                </div>

                <div className="mt-5 space-y-2">
                  {loading &&
                    Array.from({ length: 3 }).map((_, index) => (
                      <div key={index} className="h-[62px] animate-pulse rounded-xl bg-white/5" />
                    ))}
                  {!loading &&
                    services.slice(0, 4).map((service) => (
                      <div
                        key={service.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.045] px-3.5 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-royal-500/15 text-[11px] font-bold text-royal-200">
                            {service.prefix}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-medium text-white">{service.name}</p>
                            <p className="mt-0.5 text-[10px] text-navy-300/70">
                              {service.queue.nowServing
                                ? `Now serving ${service.queue.nowServing}`
                                : 'No active call'}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-semibold text-white">{service.queue.waitingCount}</p>
                          <p className="text-[9px] uppercase tracking-wide text-navy-300/60">waiting</p>
                        </div>
                      </div>
                    ))}
                  {!loading && !services.length && (
                    <div className="rounded-xl border border-white/10 px-3.5 py-8 text-center text-xs text-navy-300">
                      Queues will appear here when services open.
                    </div>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/10 pt-4 text-center">
                  <div>
                    <p className="text-lg font-semibold">{services.length}</p>
                    <p className="text-[9px] uppercase tracking-wide text-navy-300/60">Services</p>
                  </div>
                  <div>
                    <p className="text-lg font-semibold">{live.waiting}</p>
                    <p className="text-[9px] uppercase tracking-wide text-navy-300/60">Waiting</p>
                  </div>
                  <div>
                    <p className="text-lg font-semibold">{live.openCounters}</p>
                    <p className="text-[9px] uppercase tracking-wide text-navy-300/60">Counters</p>
                  </div>
                </div>
              </div>

              <div className="grid gap-2 p-2 pt-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-surface-25 p-3">
                  <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-soft">
                    <Clock3 className="h-3.5 w-3.5 text-royal-600" /> Smart wait
                  </div>
                  <p className="mt-2 text-2xl font-semibold tracking-tight text-navy-900">
                    {formatMinutes(
                      services.length
                        ? Math.round(
                            services.reduce((sum, service) => sum + service.queue.estimatedWaitMinutes, 0) /
                              services.length,
                          )
                        : 0,
                    )}
                  </p>
                  <p className="mt-1 text-[10px] text-ink-soft">Average estimated wait across services</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-surface-25 p-3">
                  <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-soft">
                    <BellRing className="h-3.5 w-3.5 text-royal-600" /> Live updates
                  </div>
                  <p className="mt-2 text-sm font-semibold text-navy-900">Know before you move</p>
                  <p className="mt-1 text-[10px] leading-4 text-ink-soft">
                    Queue changes reach the dashboard instantly over Socket.IO.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="services" className="scroll-mt-20 bg-surface-50 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <p className="eyebrow">Available now</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.035em] text-navy-900 sm:text-4xl">
                Choose where you need help.
              </h2>
              <p className="mt-3 text-sm leading-6 text-ink-soft">
                Waiting counts are read live from today’s queues. Select a service to see its
                current position and generate a token after signing in.
              </p>
            </div>
            {user?.role === 'CUSTOMER' ? (
              <Link to="/app/customer/services" className={buttonStyles('secondary', 'md')}>
                Open service catalogue <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <Link to="/login" className={buttonStyles('secondary', 'md')}>
                Sign in to take a token <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {loading &&
              Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="card h-[250px] animate-pulse p-5" />
              ))}
            {!loading &&
              services.map((service, index) => {
                const Icon = serviceIcons[index % serviceIcons.length];
                const status = service.queue.status;
                return (
                  <article key={service.id} className="card card-hover flex flex-col p-5">
                    <div className="flex items-start justify-between">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
                        <Icon className="h-5 w-5" />
                      </span>
                      <StatusBadge status={status} />
                    </div>
                    <h3 className="mt-4 text-[15px] font-semibold text-navy-900">{service.name}</h3>
                    <p className="mt-1.5 line-clamp-2 min-h-10 text-xs leading-5 text-ink-soft">
                      {service.description}
                    </p>
                    <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4 text-xs">
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-ink-faint">Waiting</p>
                        <p className="mt-1 text-lg font-semibold text-navy-900">
                          {service.queue.waitingCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-ink-faint">Est. wait</p>
                        <p className="mt-1 text-lg font-semibold text-navy-900">
                          {formatMinutes(service.queue.estimatedWaitMinutes)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-[10px] text-ink-soft">
                        {service.openCounters} open {service.openCounters === 1 ? 'counter' : 'counters'}
                      </span>
                      <Link
                        to={user?.role === 'CUSTOMER' ? '/app/customer/services' : '/login'}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-royal-700 hover:text-royal-800"
                      >
                        Get token <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </article>
                );
              })}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="scroll-mt-20 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="eyebrow">A simpler service journey</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.035em] text-navy-900 sm:text-4xl">
              Three steps from arrival to service.
            </h2>
            <p className="mt-3 text-sm leading-6 text-ink-soft">
              No printed slips, no repeated announcements and no guessing how long you will wait.
            </p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {[
              {
                icon: Ticket,
                step: '01',
                title: 'Generate a token',
                text: 'Choose an active service and receive a unique digital token for today’s queue.',
              },
              {
                icon: Clock3,
                step: '02',
                title: 'Follow the live queue',
                text: 'See the token being served, your position and an estimated wait that updates as staff work.',
              },
              {
                icon: BellRing,
                step: '03',
                title: 'Arrive on time',
                text: 'Receive an in-app notification when your token is called, then walk up to the counter.',
              },
            ].map((item) => (
              <div key={item.step} className="relative rounded-2xl border border-slate-200 bg-surface-25 p-6">
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-white">
                    <item.icon className="h-5 w-5" />
                  </span>
                  <span className="text-xs font-semibold tracking-[0.2em] text-slate-300">{item.step}</span>
                </div>
                <h3 className="mt-5 text-base font-semibold text-navy-900">{item.title}</h3>
                <p className="mt-2 text-sm leading-6 text-ink-soft">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="roles" className="scroll-mt-20 border-y border-slate-200 bg-surface-50 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:items-center">
            <div>
              <p className="eyebrow">One system, every role</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.035em] text-navy-900 sm:text-4xl">
                Built for the people serving and the people waiting.
              </h2>
              <p className="mt-4 text-sm leading-6 text-ink-soft">
                Every role gets a focused workspace. Access is protected by JWT authentication and
                role-based permissions, so staff only see their counters and administrators keep
                control of the wider operation.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link to={primaryTo} className={buttonStyles('primary', 'md')}>
                  {primaryLabel} <ArrowRight className="h-4 w-4" />
                </Link>
                <Link to="/login" className={buttonStyles('secondary', 'md')}>
                  Staff / admin sign in
                </Link>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {[
                {
                  icon: UsersRound,
                  title: 'Customers',
                  text: 'Self-service tokens, live position, ETA, notifications and token history.',
                },
                {
                  icon: BriefcaseBusiness,
                  title: 'Staff',
                  text: 'Counter-specific queues with call next, recall, skip and completion actions.',
                },
                {
                  icon: LayoutDashboard,
                  title: 'Administrators',
                  text: 'Users, services, counters, live queues, analytics and CSV reports.',
                },
              ].map((role) => (
                <div key={role.title} className="card p-5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
                    <role.icon className="h-[18px] w-[18px]" />
                  </span>
                  <h3 className="mt-4 text-sm font-semibold text-navy-900">{role.title}</h3>
                  <p className="mt-2 text-xs leading-5 text-ink-soft">{role.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-3xl bg-navy-950 px-6 py-12 text-white sm:px-10 sm:py-14">
            <div className="absolute inset-0 bg-grid opacity-[0.12]" aria-hidden="true" />
            <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-royal-200">
                  Ready when you are
                </p>
                <h2 className="mt-3 text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">
                  Turn waiting time into your time.
                </h2>
                <p className="mt-3 text-sm leading-6 text-navy-200/75">
                  Create your customer account, choose a service and carry your place in the queue
                  in your pocket.
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Link
                  to={primaryTo}
                  className={buttonStyles('primary', 'lg', 'bg-white text-navy-900 hover:bg-slate-100')}
                >
                  {primaryLabel} <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className={buttonStyles('secondary', 'lg', 'border-white/20 bg-white/5 text-white hover:bg-white/10')}
                >
                  Sign in
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
