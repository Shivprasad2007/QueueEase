import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Info, TriangleAlert, X, XCircle } from 'lucide-react';
import { cn } from '../lib/format.js';

const ToastContext = createContext(null);

const TOAST_STYLES = {
  success: {
    icon: CheckCircle2,
    className: 'border-emerald-200 bg-white',
    iconClass: 'text-emerald-600',
  },
  error: {
    icon: XCircle,
    className: 'border-red-200 bg-white',
    iconClass: 'text-red-600',
  },
  warning: {
    icon: TriangleAlert,
    className: 'border-amber-200 bg-white',
    iconClass: 'text-amber-600',
  },
  info: {
    icon: Info,
    className: 'border-slate-200 bg-white',
    iconClass: 'text-royal-600',
  },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const push = useCallback(
    (toast) => {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const item = {
        id,
        type: toast.type || 'info',
        title: toast.title || '',
        message: toast.message || '',
        duration: toast.duration ?? 4500,
      };
      setToasts((current) => [...current.slice(-3), item]);
      if (item.duration > 0) {
        const timer = setTimeout(() => dismiss(id), item.duration);
        timers.current.set(id, timer);
      }
      return id;
    },
    [dismiss],
  );

  const value = useMemo(
    () => ({
      push,
      dismiss,
      success: (title, message, options) => push({ ...options, type: 'success', title, message }),
      error: (title, message, options) => push({ ...options, type: 'error', title, message }),
      warning: (title, message, options) => push({ ...options, type: 'warning', title, message }),
      info: (title, message, options) => push({ ...options, type: 'info', title, message }),
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 top-3 z-[100] flex flex-col items-center gap-2 px-3 sm:inset-x-auto sm:right-4 sm:top-4 sm:items-end sm:px-0"
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map((toast) => {
          const style = TOAST_STYLES[toast.type] || TOAST_STYLES.info;
          const Icon = style.icon;
          return (
            <div
              key={toast.id}
              className={cn(
                'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border p-4 shadow-raised animate-slide-in',
                style.className,
              )}
              role="status"
            >
              <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', style.iconClass)} />
              <div className="min-w-0 flex-1">
                {toast.title && <p className="text-sm font-semibold text-ink">{toast.title}</p>}
                {toast.message && (
                  <p className="mt-0.5 text-[13px] leading-5 text-ink-soft">{toast.message}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="rounded-lg p-1 text-ink-faint transition hover:bg-slate-100 hover:text-ink"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside ToastProvider.');
  return context;
}
