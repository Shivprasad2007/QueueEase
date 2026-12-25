import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock3,
  Copy,
  Download,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import Button from '../ui/Button.jsx';
import { StatusBadge } from '../ui/Badge.jsx';
import { Alert } from '../ui/Common.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api, getErrorMessage } from '../../lib/api.js';
import { formatDate, formatDateTime, formatTime } from '../../lib/format.js';
import {
  extractQrReference,
  isQrExpired,
  parseServerExpiresAt,
} from '../../lib/qrExpiry.js';
import { isValidQrDataUrl } from '../../lib/qrImage.js';
import { createObjectUrlRevoker } from '../../lib/objectUrl.js';

const PERMANENT_ERROR_CODES = new Set([
  'INELIGIBLE_TOKEN',
  'FORBIDDEN',
  'TOKEN_NOT_FOUND',
  'UNAUTHORIZED',
  'MISSING_TOKEN',
]);

const ERROR_MESSAGES = {
  INELIGIBLE_TOKEN:
    'This token is no longer eligible for a QR code. Only waiting or called tokens for today’s queue can be shared.',
  QUEUE_NOT_OPEN:
    'This queue is currently paused or closed. You can generate a QR code once the queue reopens.',
  SERVICE_INACTIVE:
    'This service is currently unavailable. You can generate a QR code once it is active again.',
  FORBIDDEN: 'You can only generate a QR code for one of your own tokens.',
  TOKEN_NOT_FOUND: 'This token could not be found. It may have been removed.',
  QR_RATE_LIMITED: 'Too many QR requests were made. Please wait a moment and try again.',
  UNAUTHORIZED: 'Your session has expired. Please sign in again.',
  QR_GENERATION_ERROR: 'The QR code could not be generated right now. Please try again.',
  VALIDATION_ERROR: 'This token cannot be shared right now.',
  MISSING_TOKEN: 'Token details are missing. Close this view and try again.',
  MISSING_QR: 'The QR code was missing from the response. Please try again.',
  INVALID_QR_IMAGE:
    'The QR code image returned by the server was invalid. Please try again or regenerate it.',
  INVALID_QR_EXPIRY:
    'The QR code expiry information was invalid. Please generate a new QR code.',
};

function describeQrError(error) {
  const code = error?.response?.data?.error?.code || error?.code || '';
  if (code && ERROR_MESSAGES[code]) {
    return { code, message: ERROR_MESSAGES[code] };
  }
  return {
    code: code || 'QR_LOAD_FAILED',
    message: getErrorMessage(error, 'The QR code could not be loaded. Please try again.'),
  };
}

function qrDataUrlToBlob(dataUrl) {
  if (!isValidQrDataUrl(dataUrl)) throw new Error('Missing or invalid QR image data.');
  const match = /^data:image\/png;base64,(.+)$/.exec(dataUrl);
  if (!match) throw new Error('Unexpected QR image format.');
  const binary = window.atob(match[1]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: 'image/png' });
}

function safeFilenamePart(value) {
  const cleaned = String(value || 'token')
    .trim()
    .replace(/[^a-z0-9_-]+/gi, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'token';
}

export default function QRCodeDisplay({
  tokenId,
  tokenLabel,
  serviceName,
  queueDate,
  generatedAt,
  status,
  size = 256,
}) {
  const toast = useToast();
  const [qrCode, setQrCode] = useState(null);
  const [reference, setReference] = useState('');
  const [showReference, setShowReference] = useState(false);
  const [referenceCopied, setReferenceCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [expiresAt, setExpiresAt] = useState(null);
  const [expired, setExpired] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const copiedTimerRef = useRef(null);
  const referenceCopiedTimerRef = useRef(null);
  const objectUrlRevokerRef = useRef(null);

  function getObjectUrlRevoker() {
    if (!objectUrlRevokerRef.current) {
      objectUrlRevokerRef.current = createObjectUrlRevoker({
        revokeObjectURL: (url) => URL.revokeObjectURL(url),
        delayMs: 1000,
      });
    }
    return objectUrlRevokerRef.current;
  }

  useEffect(() => {
    let active = true;
    if (!tokenId) {
      setQrCode(null);
      setReference('');
      setError(describeQrError({ code: 'MISSING_TOKEN' }));
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setQrCode(null);
    setReference('');
    setShowReference(false);
    setReferenceCopied(false);
    setExpiresAt(null);
    setExpired(false);
    setCopied(false);

    async function loadQrCode() {
      try {
        const response = await api.get(`/public/qr/generate/${tokenId}`, {
          signal: controller.signal,
        });
        if (!active) return;
        const data = response.data?.data;
        if (!data || typeof data !== 'object' || !data.qrCode) {
          const missingError = new Error('QR code was missing from the response.');
          missingError.code = 'MISSING_QR';
          throw missingError;
        }
        if (!isValidQrDataUrl(data.qrCode)) {
          const invalidError = new Error('QR code image in the response was invalid.');
          invalidError.code = 'INVALID_QR_IMAGE';
          throw invalidError;
        }
        const expiry = parseServerExpiresAt(data.expiresAt);
        if (!expiry.ok) {
          const expiryError = new Error('QR expiry metadata is missing or invalid.');
          expiryError.code = 'INVALID_QR_EXPIRY';
          expiryError.reason = expiry.reason;
          throw expiryError;
        }
        setQrCode(data.qrCode);
        setReference(extractQrReference(data));
        setExpiresAt(expiry.expiresAtMs);
        setExpired(isQrExpired(expiry.expiresAtMs));
      } catch (loadError) {
        if (
          !active ||
          loadError?.code === 'ERR_CANCELED' ||
          loadError?.name === 'CanceledError' ||
          loadError?.name === 'AbortError'
        ) {
          return;
        }
        setQrCode(null);
        setReference('');
        setExpiresAt(null);
        setExpired(false);
        setError(describeQrError(loadError));
      } finally {
        if (active) setLoading(false);
      }
    }

    loadQrCode();

    return () => {
      active = false;
      controller.abort();
    };
  }, [tokenId, reloadKey]);

  useEffect(() => {
    if (!expiresAt || !qrCode) return undefined;
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) {
      setExpired(true);
      setCopied(false);
      setReferenceCopied(false);
      setShowReference(false);
      return undefined;
    }
    const timer = setTimeout(() => {
      setExpired(true);
      setCopied(false);
      setReferenceCopied(false);
      setShowReference(false);
    }, remaining);
    return () => clearTimeout(timer);
  }, [expiresAt, qrCode]);

  useEffect(
    () => () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      if (referenceCopiedTimerRef.current) {
        clearTimeout(referenceCopiedTimerRef.current);
      }
      objectUrlRevokerRef.current?.revokeAll();
    },
    [],
  );

  function handleRegenerate() {
    setReloadKey((current) => current + 1);
  }

  function downloadQrCode() {
    if (!qrCode || expired || downloading) return;
    setDownloading(true);
    let objectUrl = null;
    try {
      const blob = qrDataUrlToBlob(qrCode);
      objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `queueease-token-${safeFilenamePart(tokenLabel || tokenId)}-qr.png`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      // Revoke after the browser has had a chance to start the download, and
      // revoke any still-pending URLs on unmount.
      getObjectUrlRevoker().schedule(objectUrl);
      objectUrl = null;
      toast.success(
        'QR code downloaded',
        `Token ${tokenLabel || tokenId} QR code saved as an image.`,
      );
    } catch {
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // Ignore cleanup failures.
        }
      }
      toast.error(
        'Download failed',
        'Could not download the QR code. Regenerate it and try again.',
      );
    } finally {
      setDownloading(false);
    }
  }

  async function copyReference() {
    if (!reference || expired) return;
    if (!navigator.clipboard?.writeText) {
      setShowReference(true);
      toast.warning(
        'Copy not supported',
        'Show the manual code below and copy it manually.',
      );
      return;
    }
    try {
      await navigator.clipboard.writeText(reference);
      setReferenceCopied(true);
      if (referenceCopiedTimerRef.current) {
        clearTimeout(referenceCopiedTimerRef.current);
      }
      referenceCopiedTimerRef.current = setTimeout(
        () => setReferenceCopied(false),
        2000,
      );
      toast.success(
        'Reference copied',
        'Share this reference with staff for manual verification.',
      );
    } catch {
      setShowReference(true);
      toast.error(
        'Copy failed',
        'Show the manual code below and copy it manually.',
      );
    }
  }

  async function copyQrCode() {
    if (!qrCode || expired) return;
    const ClipboardItemCtor = typeof window !== 'undefined' ? window.ClipboardItem : undefined;
    if (!navigator.clipboard?.write || !ClipboardItemCtor) {
      toast.warning(
        'Copy not supported',
        'This browser cannot copy images. Download the QR code instead.',
      );
      return;
    }
    try {
      const blob = qrDataUrlToBlob(qrCode);
      await navigator.clipboard.write([new ClipboardItemCtor({ 'image/png': blob })]);
      setCopied(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopied(false), 2000);
      toast.success('Copied', 'QR code copied to clipboard.');
    } catch {
      toast.error(
        'Copy failed',
        'Could not copy the QR code to the clipboard. Download it instead.',
      );
    }
  }

  if (loading) {
    return (
      <div
        className="flex flex-col items-center gap-3 py-4"
        role="status"
        aria-live="polite"
      >
        <span className="sr-only">Loading QR code…</span>
        <div
          className="aspect-square w-full max-w-[256px] animate-pulse rounded-xl bg-slate-100"
          style={{ maxWidth: size }}
          aria-hidden="true"
        />
        <p className="text-[11px] text-ink-soft">Generating your secure QR code…</p>
      </div>
    );
  }

  if (error) {
    const canRetry = !PERMANENT_ERROR_CODES.has(error.code);
    return (
      <div className="space-y-3" role="alert">
        <Alert variant="error" icon={AlertCircle} title="QR code unavailable">
          {error.message}
        </Alert>
        {canRetry && (
          <div className="flex justify-center">
            <Button variant="secondary" size="sm" onClick={handleRegenerate}>
              <RefreshCw className="h-3.5 w-3.5" /> Try again
            </Button>
          </div>
        )}
      </div>
    );
  }

  if (!qrCode) {
    return (
      <div className="space-y-3" role="alert">
        <Alert variant="error" icon={QrCode} title="QR code unavailable">
          The QR code could not be displayed. Please try again.
        </Alert>
        <div className="flex justify-center">
          <Button variant="secondary" size="sm" onClick={handleRegenerate}>
            <RefreshCw className="h-3.5 w-3.5" /> Try again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-surface-25 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
              Token number
            </p>
            <p className="mt-0.5 break-all text-2xl font-semibold tracking-[-0.02em] text-navy-900">
              {tokenLabel || `#${tokenId}`}
            </p>
          </div>
          {status && <StatusBadge status={status} />}
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-2 text-left text-[12px] sm:grid-cols-4">
          <div className="min-w-0 rounded-xl bg-white px-3 py-2">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
              Service
            </dt>
            <dd className="mt-0.5 truncate font-medium text-ink" title={serviceName || undefined}>
              {serviceName || '—'}
            </dd>
          </div>
          <div className="min-w-0 rounded-xl bg-white px-3 py-2">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
              Date
            </dt>
            <dd className="mt-0.5 truncate font-medium text-ink">
              {formatDate(queueDate)}
            </dd>
          </div>
          <div className="min-w-0 rounded-xl bg-white px-3 py-2">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
              Time
            </dt>
            <dd className="mt-0.5 truncate font-medium text-ink">
              {formatDateTime(generatedAt)}
            </dd>
          </div>
          <div className="min-w-0 rounded-xl bg-white px-3 py-2">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
              {expiresAt ? 'Valid until' : 'Status'}
            </dt>
            <dd className="mt-0.5 truncate font-medium text-ink">
              {expiresAt ? formatTime(expiresAt) : 'Time-limited'}
            </dd>
          </div>
        </dl>
      </div>

      {expired ? (
        <div role="alert">
          <Alert variant="warning" icon={Clock3} title="QR code expired">
            <p>
              This QR code has expired. Generate a new one so staff can scan your token.
            </p>
            <Button className="mt-3" size="sm" onClick={handleRegenerate}>
              <RefreshCw className="h-3.5 w-3.5" /> Generate new QR code
            </Button>
          </Alert>
        </div>
      ) : (
        <>
          <div className="flex justify-center">
            <div
              className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
              style={{ width: size, maxWidth: '100%' }}
            >
              <img
                src={qrCode}
                alt={`QR code for token ${tokenLabel || tokenId}`}
                className="block h-auto w-full rounded-lg"
                width={size}
                height={size}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={downloadQrCode}
              loading={downloading}
              disabled={downloading}
            >
              <Download className="h-3.5 w-3.5" /> Download
            </Button>
            <Button variant="secondary" size="sm" onClick={copyQrCode}>
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" /> Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy
                </>
              )}
            </Button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-navy-900">
                  Manual verification
                </p>
                <p className="mt-0.5 text-[11px] leading-5 text-ink-soft">
                  If staff cannot scan the camera, copy this reference or show it for them
                  to enter on the Scan QR page. Only share it with counter staff.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={copyReference}
                  disabled={!reference}
                >
                  {referenceCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-500" /> Reference copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy reference
                    </>
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowReference((current) => !current)}
                  disabled={!reference}
                >
                  {showReference ? 'Hide manual code' : 'Show manual code'}
                </Button>
              </div>
            </div>
            {showReference && reference && (
              <textarea
                readOnly
                value={reference}
                aria-label="Manual verification reference"
                rows={3}
                className="input mt-3 w-full resize-y break-all bg-surface-25 font-mono text-[11px]"
                onFocus={(event) => event.currentTarget.select()}
              />
            )}
            {!reference && (
              <p className="mt-2 text-[11px] leading-5 text-amber-700">
                The manual reference is unavailable for this QR code. Generate a new QR
                code and try again.
              </p>
            )}
          </div>

          <p className="text-center text-[11px] leading-5 text-ink-soft">
            Show this code at the counter. It is time-limited and can be regenerated if it
            expires.
          </p>
        </>
      )}
    </div>
  );
}
