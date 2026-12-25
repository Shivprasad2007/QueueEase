import { describe, expect, it, vi } from 'vitest';
import {
  describeCameraFailure,
  releaseScanner,
  selectPreferredCamera,
  stopMediaTracksIn,
} from './qrCamera.js';

function makeVideo(tracks) {
  return {
    tagName: 'VIDEO',
    srcObject: { getTracks: () => tracks },
  };
}

function makeContainer(videos) {
  return {
    querySelectorAll: (selector) => (selector === 'video' ? videos : []),
  };
}

describe('QR camera failure mapping', () => {
  it('maps permission denied errors to actionable guidance', () => {
    expect(describeCameraFailure({ name: 'NotAllowedError' })).toMatch(/permission was denied/i);
    expect(describeCameraFailure({ message: 'Permission denied by user' })).toMatch(
      /permission was denied/i,
    );
  });

  it('maps missing camera and device busy errors distinctly', () => {
    expect(describeCameraFailure({ name: 'NotFoundError' })).toMatch(/No camera was found/i);
    expect(describeCameraFailure({ name: 'NotReadableError', message: 'Device in use' })).toMatch(
      /busy or unavailable/i,
    );
    expect(describeCameraFailure({ name: 'TrackStartError' })).toMatch(/busy or unavailable/i);
  });

  it('maps unsupported and insecure-context errors', () => {
    expect(describeCameraFailure({ name: 'NotSupportedError' })).toMatch(/does not support camera/i);
    expect(describeCameraFailure({ message: 'Camera requires a secure context (https)' })).toMatch(
      /secure connection/i,
    );
  });
});

describe('QR camera selection', () => {
  it('keeps an explicitly selected available camera', () => {
    const devices = [
      { id: 'front', label: 'Front Camera' },
      { id: 'rear', label: 'Rear Camera' },
    ];
    expect(selectPreferredCamera(devices, 'front')).toBe('front');
  });

  it('prefers a rear/back/environment camera and falls back to the first device', () => {
    expect(
      selectPreferredCamera([
        { id: 'front', label: 'Front Camera' },
        { id: 'rear', label: 'Back Camera' },
      ]),
    ).toBe('rear');
    expect(selectPreferredCamera([{ id: 'only', label: 'USB Camera' }])).toBe('only');
    expect(selectPreferredCamera([], 'front')).toBe('');
  });
});

describe('QR camera lifecycle cleanup', () => {
  it('stops every media track in a container', () => {
    const trackA = { stop: vi.fn() };
    const trackB = { stop: vi.fn() };
    const video = makeVideo([trackA, trackB]);
    const container = makeContainer([video]);

    expect(stopMediaTracksIn(container)).toBe(2);
    expect(trackA.stop).toHaveBeenCalledTimes(1);
    expect(trackB.stop).toHaveBeenCalledTimes(1);
    expect(video.srcObject).toBeNull();
  });

  it('stops tracks even when scanner.stop() rejects and still clears', async () => {
    const track = { stop: vi.fn() };
    const video = makeVideo([track]);
    const container = makeContainer([video]);
    const scanner = {
      isScanning: true,
      stop: vi.fn().mockRejectedValue(new Error('stop failed')),
      clear: vi.fn(),
    };

    const result = await releaseScanner(scanner, { container });

    expect(result.stopError).toBeInstanceOf(Error);
    expect(track.stop).toHaveBeenCalled();
    expect(video.srcObject).toBeNull();
    expect(scanner.clear).toHaveBeenCalledTimes(1);
  });

  it('stops tracks when scanner.stop() throws synchronously or clear() throws', async () => {
    const track = { stop: vi.fn() };
    const video = makeVideo([track]);
    const container = makeContainer([video]);
    const scanner = {
      isScanning: true,
      stop: vi.fn(() => {
        throw new Error('Cannot stop');
      }),
      clear: vi.fn(() => {
        throw new Error('Cannot clear while scanning');
      }),
    };

    const result = await releaseScanner(scanner, { container });

    expect(result.stopError).toBeInstanceOf(Error);
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(video.srcObject).toBeNull();
  });

  it('recovers from a hung scanner.stop() using a bounded timeout', async () => {
    const track = { stop: vi.fn() };
    const video = makeVideo([track]);
    const container = makeContainer([video]);
    const scanner = {
      isScanning: true,
      stop: vi.fn(() => new Promise(() => {})),
      clear: vi.fn(),
    };

    await releaseScanner(scanner, { container, stopTimeoutMs: 5 });

    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(scanner.clear).toHaveBeenCalledTimes(1);
  });

  it('stops tracks even when there is no scanner instance', async () => {
    const track = { stop: vi.fn() };
    const container = makeContainer([makeVideo([track])]);

    const result = await releaseScanner(null, { container });

    expect(result.stopError).toBeNull();
    expect(track.stop).toHaveBeenCalledTimes(1);
  });

  it('continues stopping other tracks if one track.stop() throws', () => {
    const failingTrack = {
      stop: vi.fn(() => {
        throw new Error('track already ended');
      }),
    };
    const healthyTrack = { stop: vi.fn() };
    const video = makeVideo([failingTrack, healthyTrack]);

    expect(stopMediaTracksIn(makeContainer([video]))).toBe(1);
    expect(healthyTrack.stop).toHaveBeenCalledTimes(1);
  });
});
