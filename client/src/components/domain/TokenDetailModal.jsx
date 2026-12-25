import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CircleSlash2,
  Hash,
  Layers3,
  Timer,
  UserRound,
} from 'lucide-react';
import Modal from '../ui/Modal.jsx';
import Button from '../ui/Button.jsx';
import { StatusBadge } from '../ui/Badge.jsx';
import { Alert, Spinner } from '../ui/Common.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { formatDateTime, formatDate } from '../../lib/format.js';
import { useToast } from '../../context/ToastContext.jsx';
import QRCodeDisplay from './QRCodeDisplay.jsx';
import TokenFeedbackPanel from './TokenFeedback.jsx';

export default function TokenDetailModal({
  open,
  tokenId,
  scope = 'customer',
  onClose,
  onChanged,
  allowCancel = true,
}) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (!open || !tokenId) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    setData(null);
    const endpoint = scope === 'admin' ? `/admin/tokens/${tokenId}` : `/customer/tokens/${tokenId}`;
    api
      .get(endpoint)
      .then((response) => {
        if (active) setData(response.data.data);
      })
      .catch((loadError) => {
        if (active) setError(getErrorMessage(loadError, 'Unable to load this token.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, tokenId, scope]);

  async function handleCancel() {
    setCancelling(true);
    try {
      const endpoint =
        scope === 'admin' ? `/admin/tokens/${tokenId}/cancel` : `/customer/tokens/${tokenId}/cancel`;
      const response = await api.post(endpoint);
      toast.success('Token cancelled', response.data.message);
      onChanged?.();
      onClose?.();
    } catch (cancelError) {
      toast.error('Could not cancel token', getErrorMessage(cancelError));
    } finally {
      setCancelling(false);
    }
  }

  const token = data?.token;
  const history = data?.history || [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={token ? `Token ${token.label}` : 'Token details'}
      description={token ? `${token.service.name} · ${formatDate(token.queue.date)}` : 'Loading token record…'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {scope === 'customer' && token?.status === 'WAITING' && allowCancel && (
            <Button variant="danger" loading={cancelling} onClick={handleCancel}>
              Cancel token
            </Button>
          )}
          {scope === 'admin' && token?.status === 'WAITING' && (
            <Button variant="danger" loading={cancelling} onClick={handleCancel}>
              Cancel token
            </Button>
          )}
        </>
      }
    >
      {loading && (
        <div className="flex items-center justify-center py-12">
          <Spinner className="h-7 w-7" />
        </div>
      )}

      {!loading && error && (
        <Alert variant="error" icon={AlertCircle} title="Token unavailable">
          {error}
        </Alert>
      )}

      {!loading && token && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-surface-25 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  Token number
                </p>
                <p className="mt-1 text-3xl font-semibold tracking-[-0.03em] text-navy-900">
                  {token.label}
                </p>
              </div>
              <StatusBadge status={token.status} />
            </div>
            <div className="mt-4 grid gap-3 text-[13px] sm:grid-cols-2">
              <Detail icon={Layers3} label="Service" value={token.service.name} />
              <Detail icon={Hash} label="Queue position" value={token.position ?? '—'} />
              <Detail icon={CalendarClock} label="Generated" value={formatDateTime(token.createdAt)} />
              <Detail icon={Timer} label="Estimated wait" value={
                token.estimatedWaitMinutes === null || token.estimatedWaitMinutes === undefined
                  ? '—'
                  : `${token.estimatedWaitMinutes} min`
              } />
              {token.counter && <Detail icon={UserRound} label="Counter" value={token.counter.name} />}
              {token.calledBy && <Detail icon={UserRound} label="Served by" value={token.calledBy.name} />}
              {scope === 'admin' && (
                <Detail icon={UserRound} label="Customer" value={token.customer?.name} />
              )}
            </div>
          </div>

          {/* QR code section - only shown for eligible (scannable) tokens */}
          {scope === 'customer' && ['WAITING', 'CALLED'].includes(token.status) && (
            <div className="rounded-2xl border border-slate-200 bg-surface-25 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-navy-900">Your QR token</p>
                  <p className="text-[11px] text-ink-soft">
                    Show this code at the counter, or download it and present it later.
                  </p>
                </div>
                <StatusBadge status={token.status} />
              </div>
              <div className="mt-3">
                <QRCodeDisplay
                  tokenId={token.id}
                  tokenLabel={token.label}
                  serviceName={token.service.name}
                  queueDate={token.queue.date}
                  generatedAt={token.createdAt}
                  status={token.status}
                  size={224}
                />
              </div>
            </div>
          )}

          <TokenFeedbackPanel
            token={token}
            readOnly={scope !== 'customer'}
            onSubmitted={(feedback) => {
              setData((current) =>
                current ? { ...current, token: { ...current.token, feedback } } : current,
              );
              onChanged?.();
            }}
          />

          <div>
            <h3 className="text-sm font-semibold text-navy-900">Status timeline</h3>
            {history.length ? (
              <ol className="mt-3 space-y-3">
                {history.map((entry) => (
                  <li key={entry.id} className="relative flex gap-3 pl-1">
                    <span className="mt-1.5 flex h-2 w-2 shrink-0 rounded-full bg-royal-500" />
                    <div className="min-w-0 flex-1 border-b border-slate-100 pb-3 last:border-0 last:pb-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[13px] font-semibold text-ink">
                          {String(entry.action || '').replaceAll('_', ' ').toLowerCase()}
                        </p>
                        {entry.fromStatus && entry.fromStatus !== entry.toStatus && (
                          <span className="text-[11px] text-ink-faint">
                            {entry.fromStatus} → {entry.toStatus}
                          </span>
                        )}
                        <span className="ml-auto text-[11px] text-ink-soft">
                          {formatDateTime(entry.createdAt)}
                        </span>
                      </div>
                      {entry.notes && <p className="mt-0.5 text-xs leading-5 text-ink-soft">{entry.notes}</p>}
                      {entry.performedBy && (
                        <p className="mt-0.5 text-[11px] text-ink-faint">By {entry.performedBy}</p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 py-5 text-xs text-ink-soft">
                <CircleSlash2 className="h-4 w-4" /> No history entries are available for this token.
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

function Detail({ icon: Icon, label, value }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl bg-white px-3 py-2.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" />
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-faint">{label}</p>
        <p className="truncate text-[13px] font-medium text-ink">{value ?? '—'}</p>
      </div>
    </div>
  );
}
