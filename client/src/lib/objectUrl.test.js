import { afterEach, describe, expect, it, vi } from 'vitest';
import { createObjectUrlRevoker } from './objectUrl.js';

describe('object URL revocation lifecycle', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('revokes a scheduled URL only after the grace delay', () => {
    vi.useFakeTimers();
    const revoke = vi.fn();
    const revoker = createObjectUrlRevoker({ revokeObjectURL: revoke, delayMs: 1000 });

    revoker.schedule('blob:one');
    expect(revoker.pendingCount()).toBe(1);
    vi.advanceTimersByTime(999);
    expect(revoke).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith('blob:one');
    expect(revoker.pendingCount()).toBe(0);
  });

  it('revokes pending URLs immediately on unmount cleanup and clears timers', () => {
    vi.useFakeTimers();
    const revoke = vi.fn();
    const revoker = createObjectUrlRevoker({ revokeObjectURL: revoke, delayMs: 1000 });

    revoker.schedule('blob:one');
    revoker.schedule('blob:two');
    revoker.revokeAll();

    expect(revoke.mock.calls.map(([url]) => url)).toEqual(['blob:one', 'blob:two']);
    expect(revoker.pendingCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(revoke).toHaveBeenCalledTimes(2);
  });

  it('does not revoke the same URL twice and ignores invalid input', () => {
    vi.useFakeTimers();
    const revoke = vi.fn();
    const revoker = createObjectUrlRevoker({ revokeObjectURL: revoke, delayMs: 500 });

    revoker.schedule('');
    revoker.schedule(null);
    revoker.schedule('blob:same');
    revoker.schedule('blob:same');
    expect(revoker.pendingCount()).toBe(1);

    vi.advanceTimersByTime(500);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith('blob:same');
  });

  it('swallows revocation errors and requires a callback', () => {
    vi.useFakeTimers();
    const revoke = vi.fn(() => {
      throw new Error('revoke failed');
    });
    const revoker = createObjectUrlRevoker({ revokeObjectURL: revoke, delayMs: 100 });
    revoker.schedule('blob:one');
    expect(() => vi.advanceTimersByTime(100)).not.toThrow();
    expect(() => createObjectUrlRevoker()).toThrow(TypeError);
    expect(() => createObjectUrlRevoker({ revokeObjectURL: revoke, delayMs: -1 })).toThrow(TypeError);
  });
});
