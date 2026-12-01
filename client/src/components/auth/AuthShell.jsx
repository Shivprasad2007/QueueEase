import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { formatMinutes } from '../../lib/format.js';

export default function AuthShell({ children, title, subtitle, footer, badge = 'Customer portal' }) {
  const [services, setServices] = useState([]);

  useEffect(() => {
    api
      .get('/public/services')
      .then((response) => setServices(response.data.data.services.slice(0, 3)))
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-surface-50">
      <div className="mx-auto grid max-w-6xl gap-0 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_0.92fr] lg:items-stretch lg:gap-10 lg:py-14">
        <div className="flex flex-col justify-center">
          <div className="mx-auto w-full max-w-md">
            <p className="eyebrow">{badge}</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-[-0.035em] text-navy-900">{title}</h1>
            <p className="mt-2 text-sm leading-6 text-ink-soft">{subtitle}</p>
            <div className="mt-7">{children}</div>
            {footer && <div className="mt-6 text-center text-[13px] text-ink-soft">{footer}</div>}
          </div>
        </div>

        <div className="relative mt-10 hidden overflow-hidden rounded-3xl bg-navy-950 p-8 text-white shadow-pop lg:mt-0 lg:flex lg:flex-col lg:justify-between">
          <div className="absolute inset-0 bg-grid opacity-[0.14]" aria-hidden="true" />
          <div className="relative">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-navy-100">
              <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-emerald-400" />
              Live queue intelligence
            </span>
            <h2 className="mt-8 max-w-sm text-[32px] font-semibold leading-[1.15] tracking-[-0.04em]">
              Your time belongs to you, not to a waiting room.
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-6 text-navy-200/75">
              Track your position in real time, arrive when it matters, and let staff move the
              queue forward with one clear workspace.
            </p>
          </div>

          <div className="relative mt-10 rounded-2xl border border-white/10 bg-white/[0.07] p-4 backdrop-blur">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-navy-300">
                Live services
              </p>
              <span className="text-[10px] text-navy-300/60">Today</span>
            </div>
            <div className="mt-3 space-y-2">
              {services.length ? (
                services.map((service) => (
                  <div
                    key={service.id}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-navy-900/50 px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-royal-500/20 text-[10px] font-bold text-royal-200">
                        {service.prefix}
                      </span>
                      <p className="truncate text-xs font-medium text-navy-100">{service.name}</p>
                    </div>
                    <span className="ml-3 whitespace-nowrap text-[11px] text-navy-300">
                      {service.queue.waitingCount} waiting
                    </span>
                  </div>
                ))
              ) : (
                <div className="rounded-xl border border-white/10 bg-navy-900/50 px-3 py-3 text-xs text-navy-300">
                  Queue data is loading…
                </div>
              )}
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3 text-[11px] text-navy-300/70">
              <span>Average wait today</span>
              <span className="font-semibold text-white">
                {formatMinutes(
                  services.length
                    ? Math.round(
                        services.reduce((sum, service) => sum + service.queue.estimatedWaitMinutes, 0) /
                          services.length,
                      )
                    : 0,
                )}
              </span>
            </div>
          </div>

          <div className="relative mt-6 grid grid-cols-3 gap-3 text-center">
            {[
              ['Real-time', 'Queue updates'],
              ['Role-based', 'Secure access'],
              ['Digital', 'Token history'],
            ].map(([value, label]) => (
              <div key={label} className="rounded-xl border border-white/10 px-2 py-3">
                <p className="text-[11px] font-semibold text-white">{value}</p>
                <p className="mt-0.5 text-[10px] text-navy-300/70">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
