import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock3,
  Hash,
  Layers3,
  MonitorCog,
  QrCode,
  Square,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import Button from '../ui/Button.jsx';
import { Select, Textarea } from '../ui/Input.jsx';
import { StatusBadge } from '../ui/Badge.jsx';
import { Alert } from '../ui/Common.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api } from '../../lib/api.js';
import { formatDateTime } from '../../lib/format.js';
import {
  describeCameraFailure,
  releaseScanner,
  selectPreferredCamera,
  stopMediaTracksIn,
} from '../../lib/qrCamera.js';
import {
  formatQueuePosition,
  isCompleteScanResult,
  resolveScanError,
} from '../../lib/qrScan.js';

let html5QrcodePromise = null;

function loadHtml5Qrcode() {
  if (!html5QrcodePromise) {
    html5QrcodePromise = import('html5-qrcode')
      .then((module) => module.Html5Qrcode)
      .catch((error) => {
        html5QrcodePromise = null;
        throw error;
      });
  }
  return html5QrcodePromise;
}

export default function QRScanner({ onScan }) {
  const toast = useToast();
  const [readerId] = useState(() => `staff-qr-reader-${Math.random().toString(36).slice(2)}`);
  const [cameraState, setCameraState] = useState('idle');
  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [manualReference, setManualReference] = useState('');
  const [manualError, setManualError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [scanError, setScanError] = useState(null);
  const [result, setResult] = useState(null);

  const scannerRef = useRef(null);
  const readerContainerRef = useRef(null);
  const scanningRef = useRef(false);
  const startingRef = useRef(false);
  const stoppingRef = useRef(null);
  const handledRef = useRef(false);
  const processingRef = useRef(false);
  const mountedRef = useRef(true);

  function getReaderContainer() {
    if (readerContainerRef.current) return readerContainerRef.current;
    return typeof document !== 'undefined' ? document.getElementById(readerId) : null;
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      handledRef.current = true;
      processingRef.current = false;
      scanningRef.current = false;
      startingRef.current = false;
      const scanner = scannerRef.current;
      scannerRef.current = null;
      const container = getReaderContainer();
      // Stop every live track synchronously during unmount so navigation or
      // errors can never leave the camera active while async teardown settles.
      stopMediaTracksIn(container);
      if (scanner) {
        const pending = releaseScanner(scanner, { container }).finally(() => {
          if (stoppingRef.current === pending) stoppingRef.current = null;
        });
        stoppingRef.current = pending;
        pending.catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readerId]);

  async function stopCamera() {
    if (stoppingRef.current) {
      await stoppingRef.current.catch(() => {});
      return;
    }
    scanningRef.current = false;
    const scanner = scannerRef.current;
    const container = getReaderContainer();
    if (!scanner) {
      stopMediaTracksIn(container);
      if (mountedRef.current) setCameraState('idle');
      return;
    }
    if (mountedRef.current) setCameraState('stopping');
    let cleanup;
    cleanup = releaseScanner(scanner, { container }).finally(() => {
      if (scannerRef.current === scanner) scannerRef.current = null;
      if (stoppingRef.current === cleanup) stoppingRef.current = null;
      if (mountedRef.current) setCameraState('idle');
    });
    stoppingRef.current = cleanup;
    await cleanup.catch(() => {});
  }

  async function processReference(reference) {
    try {
      const response = await api.post('/staff/qr/scan', { reference });
      if (!mountedRef.current) return;
      const data = response.data?.data;
      if (!isCompleteScanResult(data)) {
        setResult(null);
        setScanError({
          code: 'UNEXPECTED_RESPONSE',
          title: 'Could not read scan result',
          message: 'The scan result was incomplete or invalid. Please scan the QR code again.',
        });
        return;
      }
      setResult(data);
      setScanError(null);
      setManualReference('');
      setManualError('');
      toast.success(
        'Token verified',
        response.data?.message || `Token ${data.token.label} verified.`,
      );
      onScan?.(data);
    } catch (error) {
      if (!mountedRef.current) return;
      setResult(null);
      setScanError(resolveScanError(error));
    } finally {
      processingRef.current = false;
      if (mountedRef.current) setSubmitting(false);
    }
  }

  function handleDecodedText(decodedText) {
    if (handledRef.current || processingRef.current) return;
    const reference = String(decodedText || '').trim();
    if (!reference) return;
    handledRef.current = true;
    processingRef.current = true;
    setSubmitting(true);
    setScanError(null);
    setResult(null);
    setManualError('');
    stopCamera().finally(() => {
      if (!mountedRef.current) {
        processingRef.current = false;
        return;
      }
      processReference(reference);
    });
  }

  async function startCamera() {
    if (
      startingRef.current ||
      scanningRef.current ||
      stoppingRef.current ||
      cameraState !== 'idle' ||
      processingRef.current
    ) {
      return;
    }
    startingRef.current = true;
    handledRef.current = false;
    setCameraError('');
    setScanError(null);
    setResult(null);
    setCameraState('starting');
    let scanner = null;

    try {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        const unsupported = new Error('Camera media devices are unavailable.');
        unsupported.name = 'NotSupportedError';
        throw unsupported;
      }

      const Html5Qrcode = await loadHtml5Qrcode();
      const devices = await Html5Qrcode.getCameras();
      if (!mountedRef.current) return;

      if (!Array.isArray(devices) || devices.length === 0) {
        setCameras([]);
        setCameraState('idle');
        setCameraError(
          'No camera was found on this device. Connect a camera or use manual entry below.',
        );
        return;
      }

      setCameras(devices);
      const cameraId = selectPreferredCamera(devices, selectedCameraId);
      if (!selectedCameraId || cameraId !== selectedCameraId) {
        setSelectedCameraId(cameraId);
      }

      // Capture the reader element while mounted so unmount cleanup can still
      // stop tracks after React detaches the container from the document.
      readerContainerRef.current = getReaderContainer();
      scanner = new Html5Qrcode(readerId, {
        verbose: false,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      });
      scannerRef.current = scanner;

      await scanner.start(
        cameraId,
        {
          fps: 10,
          qrbox: (viewfinderWidth, viewfinderHeight) => {
            const size = Math.max(
              160,
              Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.68),
            );
            return { width: size, height: size };
          },
        },
        handleDecodedText,
        () => {
          // Decode misses happen continuously between frames and are not errors.
        },
      );

      if (!mountedRef.current || scannerRef.current !== scanner) {
        await releaseScanner(scanner, { container: getReaderContainer() });
        if (scannerRef.current === scanner) scannerRef.current = null;
        return;
      }

      scanningRef.current = true;
      setCameraState('scanning');
      setCameraError('');
    } catch (error) {
      if (scanner) {
        await releaseScanner(scanner, { container: getReaderContainer() });
      }
      if (scannerRef.current === scanner) scannerRef.current = null;
      if (!mountedRef.current) return;
      setCameraState('idle');
      setCameraError(describeCameraFailure(error));
    } finally {
      startingRef.current = false;
    }
  }

  async function handleStopCamera() {
    handledRef.current = false;
    await stopCamera();
    if (mountedRef.current) setCameraError('');
  }

  function handleCameraChange(event) {
    setSelectedCameraId(event.target.value);
  }

  function handleManualChange(event) {
    setManualReference(event.target.value);
    if (manualError) setManualError('');
  }

  function handleManualClear() {
    setManualReference('');
    setManualError('');
  }

  async function handleManualSubmit(event) {
    event.preventDefault();
    if (processingRef.current) return;
    const reference = manualReference.trim();
    if (!reference) {
      setManualError('Paste or enter the full QR reference before verifying.');
      return;
    }
    if (reference.length > 1024) {
      setManualError(
        'This QR reference is too long. Ask the customer to refresh their QR code.',
      );
      return;
    }
    if (!reference.startsWith('{')) {
      setManualError(
        'Enter the full QR reference from the customer’s QR code, not only the token label.',
      );
      return;
    }

    handledRef.current = true;
    processingRef.current = true;
    setSubmitting(true);
    setManualError('');
    setScanError(null);
    setResult(null);
    if (scanningRef.current) await stopCamera();
    await processReference(reference);
  }

  const statusLabel = submitting
    ? 'Verifying token…'
    : cameraState === 'starting'
      ? 'Starting camera…'
      : cameraState === 'stopping'
        ? 'Stopping camera…'
        : cameraState === 'scanning'
          ? 'Scanning'
          : scanError
            ? 'Scan failed'
            : result
              ? 'Token verified'
              : 'Camera off';

  const statusTone = submitting
    ? 'border-royal-200 bg-royal-50 text-royal-800'
    : cameraState === 'starting' || cameraState === 'stopping'
      ? 'border-amber-200 bg-amber-50 text-amber-800'
      : cameraState === 'scanning'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
        : scanError
          ? 'border-red-200 bg-red-50 text-red-700'
          : result
            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
            : 'border-slate-200 bg-white text-ink-soft';

  return (
    <div className="space-y-6">
      <section
        className="rounded-2xl border border-slate-200 bg-surface-25 p-4 sm:p-5"
        aria-labelledby="qr-camera-heading"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3
              id="qr-camera-heading"
              className="flex items-center gap-2 text-sm font-semibold text-navy-900"
            >
              <Camera className="h-4 w-4 text-royal-700" /> Camera scan
            </h3>
            <p className="mt-1 max-w-xl text-[12px] leading-5 text-ink-soft">
              Point the camera at the customer’s QueueEase QR code. The camera stops
              automatically once a code is detected.
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusTone}`}
            aria-live="polite"
          >
            {statusLabel}
          </span>
        </div>

        {cameras.length > 0 && (
          <Select
            label="Camera"
            value={selectedCameraId}
            onChange={handleCameraChange}
            disabled={cameraState !== 'idle' || submitting || cameras.length < 2}
            hint={
              cameras.length < 2
                ? 'Only one camera is available on this device.'
                : 'Choose which camera to use before starting.'
            }
            containerClassName="mt-4 max-w-md"
          >
            {cameras.map((camera, index) => (
              <option key={camera.id} value={camera.id}>
                {camera.label || `Camera ${index + 1}`}
              </option>
            ))}
          </Select>
        )}

        <div className="relative mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-navy-950">
          <div
            id={readerId}
            className="min-h-[260px] w-full [&_video]:!h-full [&_video]:!w-full [&_video]:object-cover"
          />
          {cameraState !== 'scanning' && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center">
              <QrCode className="h-10 w-10 text-navy-300" />
              <p className="text-[13px] font-semibold text-white">
                {cameraState === 'starting'
                  ? 'Starting camera…'
                  : cameraState === 'stopping'
                    ? 'Stopping camera…'
                    : 'Camera preview is off'}
              </p>
              <p className="max-w-xs text-[11px] leading-5 text-navy-300">
                Start the camera to scan a QR code. If camera access is unavailable, use
                manual entry below.
              </p>
            </div>
          )}
          {cameraState === 'scanning' && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-navy-950/75 px-3 py-2 text-center text-[11px] font-medium text-white">
              Align the QR code inside the frame…
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            onClick={startCamera}
            loading={cameraState === 'starting'}
            disabled={cameraState !== 'idle' || submitting}
          >
            <Camera className="h-4 w-4" /> Start camera
          </Button>
          <Button
            variant="secondary"
            onClick={handleStopCamera}
            disabled={cameraState !== 'scanning'}
          >
            <Square className="h-3.5 w-3.5" /> Stop camera
          </Button>
        </div>

        {cameraError && (
          <div role="alert" className="mt-4">
            <Alert variant="warning" icon={TriangleAlert} title="Camera unavailable">
              {cameraError}
            </Alert>
          </div>
        )}
      </section>

      <section
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
        aria-labelledby="qr-manual-heading"
      >
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-royal-50 text-royal-700">
            <QrCode className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h3 id="qr-manual-heading" className="text-sm font-semibold text-navy-900">
              Manual QR reference
            </h3>
            <p className="mt-0.5 max-w-2xl text-[12px] leading-5 text-ink-soft">
              Use this if the camera cannot be used. Ask the customer to choose “Show manual
              code” or “Copy reference” on their QR screen, then paste the full reference
              here — a bare token label such as “AB-101” cannot be verified.
            </p>
          </div>
        </div>

        <form onSubmit={handleManualSubmit} className="mt-4 space-y-3" noValidate>
          <Textarea
            label="QR reference"
            value={manualReference}
            onChange={handleManualChange}
            rows={3}
            placeholder="Paste the full QR reference here"
            error={manualError}
            hint="The reference is verified by the server and checked against your assigned counters and services."
            maxLength={1024}
            disabled={submitting}
            className="font-mono text-[12px]"
            autoComplete="off"
            spellCheck={false}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" loading={submitting} disabled={cameraState === 'starting'}>
              <CheckCircle2 className="h-4 w-4" /> Verify reference
            </Button>
            {manualReference && !submitting && (
              <Button type="button" variant="ghost" onClick={handleManualClear}>
                Clear
              </Button>
            )}
          </div>
        </form>
      </section>

      {scanError && (
        <div role="alert">
          <Alert variant="error" icon={AlertCircle} title={scanError.title}>
            {scanError.message}
          </Alert>
        </div>
      )}

      {result && (
        <section
          aria-live="polite"
          aria-labelledby="qr-result-heading"
          className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h3 id="qr-result-heading" className="text-sm font-semibold text-navy-900">
                  Token verified
                </h3>
                <p className="mt-0.5 text-[12px] leading-5 text-ink-soft">
                  The QR reference is valid and this successful verification was recorded
                  against your staff account.
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
                Token status
              </p>
              <div className="mt-1 flex justify-end">
                <StatusBadge status={result.token.status} />
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-2xl border border-emerald-200 bg-white p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
                  Token number
                </p>
                <p className="mt-0.5 break-all text-3xl font-semibold tracking-[-0.03em] text-navy-900">
                  {result.token.label}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
                  Scan time
                </p>
                <p className="mt-0.5 text-[13px] font-semibold text-ink">
                  {formatDateTime(result.scan.scannedAt)}
                </p>
              </div>
            </div>

            <dl className="mt-4 grid gap-2 text-left sm:grid-cols-2">
              <ResultItem
                icon={UserRound}
                label="Customer"
                value={result.token.customer?.name || '—'}
              />
              <ResultItem
                icon={Layers3}
                label="Service"
                value={result.token.service?.name || '—'}
              />
              <ResultItem
                icon={MonitorCog}
                label="Counter"
                value={result.token.counter?.name || 'Not assigned yet'}
              />
              <ResultItem
                icon={Hash}
                label="Queue position"
                value={formatQueuePosition(result.token)}
              />
              <ResultItem
                icon={Clock3}
                label="Token created"
                value={formatDateTime(result.token.createdAt)}
              />
              <ResultItem
                icon={CheckCircle2}
                label="Token status"
                value={<StatusBadge status={result.token.status} />}
              />
            </dl>
          </div>

          <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-5 text-emerald-900">
            <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            A token can only be verified successfully once. Ask the customer to keep their
            QR code open until you confirm the result.
          </p>
        </section>
      )}
    </div>
  );
}

function ResultItem({ icon: Icon, label, value, hint }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-surface-25 px-3 py-2.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" />
      <div className="min-w-0">
        <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
          {label}
        </dt>
        <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value}</dd>
        {hint && <p className="mt-0.5 text-[11px] text-ink-soft">{hint}</p>}
      </div>
    </div>
  );
}
