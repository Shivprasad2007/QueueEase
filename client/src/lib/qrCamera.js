const DEFAULT_STOP_TIMEOUT_MS = 3000;

/**
 * Stop every MediaStream track attached to video elements inside a container.
 * Used as a safety net so a failed or hung Html5Qrcode.stop() cannot leave the
 * camera active.
 */
export function stopMediaTracksIn(root) {
  if (!root) return 0;
  const videos = [];
  if (typeof root.querySelectorAll === 'function') {
    for (const video of root.querySelectorAll('video')) videos.push(video);
  }
  if (typeof root.tagName === 'string' && root.tagName.toLowerCase() === 'video') {
    videos.push(root);
  }

  const seen = new Set();
  let stopped = 0;
  for (const video of videos) {
    if (!video || seen.has(video)) continue;
    seen.add(video);
    const stream = video.srcObject;
    if (stream && typeof stream.getTracks === 'function') {
      for (const track of stream.getTracks()) {
        if (!track || typeof track.stop !== 'function') continue;
        try {
          track.stop();
          stopped += 1;
        } catch {
          // Continue stopping any remaining tracks.
        }
      }
    }
    try {
      if ('srcObject' in video) video.srcObject = null;
    } catch {
      // Ignore read-only or non-standard video objects.
    }
  }
  return stopped;
}

/**
 * Safely tear down an Html5Qrcode instance:
 * 1. Stop all DOM media tracks immediately (even if stop() rejects/hangs).
 * 2. Await scanner.stop() with a bounded timeout.
 * 3. Stop tracks again, then attempt clear() without ever rejecting.
 */
export async function releaseScanner(
  scanner,
  { container = null, stopTimeoutMs = DEFAULT_STOP_TIMEOUT_MS } = {},
) {
  stopMediaTracksIn(container);
  let stopError = null;

  if (scanner) {
    let stopPromise = null;
    try {
      if (scanner.isScanning && typeof scanner.stop === 'function') {
        stopPromise = Promise.resolve(scanner.stop());
      }
    } catch (error) {
      stopError = error;
    }

    if (stopPromise) {
      let timer = null;
      try {
        await Promise.race([
          stopPromise,
          new Promise((resolve) => {
            timer = setTimeout(resolve, stopTimeoutMs);
          }),
        ]);
      } catch (error) {
        stopError = error;
      } finally {
        if (timer) clearTimeout(timer);
      }
      // The scanner may still reject after the timeout; swallow late failures.
      stopPromise.catch(() => {});
    }

    stopMediaTracksIn(container);
    try {
      if (typeof scanner.clear === 'function') scanner.clear();
    } catch {
      // clear() throws if stop() failed and the scanner still thinks it scans.
    }
    stopMediaTracksIn(container);
  }

  return { stopError };
}

export function selectPreferredCamera(devices, selectedCameraId) {
  const list = Array.isArray(devices) ? devices : [];
  if (!list.length) return '';
  if (selectedCameraId && list.some((device) => device.id === selectedCameraId)) {
    return selectedCameraId;
  }
  const preferred =
    list.find((device) => /back|rear|environment/i.test(device.label || '')) || list[0];
  return preferred?.id || '';
}

export function describeCameraFailure(error) {
  const name = error?.name || '';
  const raw = `${error?.message || error || ''}`.toLowerCase();
  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'SecurityError' ||
    raw.includes('notallowederror') ||
    raw.includes('permissiondeniederror') ||
    raw.includes('permission') ||
    raw.includes('denied') ||
    raw.includes('notallowed')
  ) {
    return 'Camera permission was denied. Allow camera access in your browser settings, or use manual entry below.';
  }
  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    raw.includes('notfounderror') ||
    raw.includes('devicesnotfounderror') ||
    raw.includes('no camera') ||
    raw.includes('requested device not found') ||
    raw.includes('not found')
  ) {
    return 'No camera was found on this device. Connect a camera or use manual entry below.';
  }
  if (
    name === 'NotReadableError' ||
    name === 'TrackStartError' ||
    name === 'AbortError' ||
    raw.includes('notreadableerror') ||
    raw.includes('trackstarterror') ||
    raw.includes('could not start') ||
    raw.includes('in use') ||
    raw.includes('busy') ||
    raw.includes('track start') ||
    raw.includes('notreadable')
  ) {
    return 'The camera is busy or unavailable. Close other apps using it and try again, or use manual entry below.';
  }
  if (name === 'OverconstrainedError' || raw.includes('overconstrainederror')) {
    return 'The selected camera does not support the requested settings. Choose another camera or use manual entry below.';
  }
  if (raw.includes('secure') || raw.includes('https')) {
    return 'Camera access requires a secure connection (HTTPS or localhost). Use manual entry below.';
  }
  if (
    name === 'NotSupportedError' ||
    raw.includes('not supported') ||
    raw.includes('mediadevices')
  ) {
    return 'This browser or connection does not support camera access. Use manual entry below.';
  }
  return 'Could not start the camera. Check browser camera permissions and try again, or use manual entry below.';
}
