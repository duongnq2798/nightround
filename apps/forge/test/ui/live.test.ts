import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REALTIME_CHANNEL } from '../../src/keys';
import type { ScanProgress, ScanStatus } from '../../src/ports';
import {
  POLL_MS,
  parseProgress,
  REFETCH_GAP_MS,
  SILENCE_MS,
  watchScan,
} from '../../static/app/src/queue/live';

type Callback = (payload: unknown, error?: Error) => void;

/** A stand-in for realtime.subscribeGlobal that the test drives by hand. */
function fakeBridge() {
  const bridge = {
    channel: null as string | null,
    callback: null as Callback | null,
    unsubscribe: vi.fn(async () => undefined),
    resolve: null as null | (() => void),
    subscribe: vi.fn(),
    send(payload: unknown) {
      bridge.callback?.(payload);
    },
  };
  bridge.subscribe.mockImplementation((channel: string, callback: Callback) => {
    bridge.channel = channel;
    bridge.callback = callback;
    return Promise.resolve({ unsubscribe: bridge.unsubscribe });
  });
  return bridge;
}

const progress = (over: Partial<ScanProgress> = {}): ScanProgress => ({
  scanId: 'scan-1',
  seq: 3,
  status: 'running',
  total: 412,
  reviewed: 10,
  evaluated: 0,
  candidates: 0,
  held: 0,
  skipped: 0,
  ...over,
});

function start(status: () => ScanStatus | null = () => 'running') {
  const bridge = fakeBridge();
  const refetch = vi.fn(async () => status());
  const onProgress = vi.fn();
  const log = vi.fn();
  const stop = watchScan({
    scanId: 'scan-1',
    subscribe: bridge.subscribe,
    refetch,
    onProgress,
    since: Date.now(),
    log,
  });
  return { bridge, refetch, onProgress, log, stop };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('watchScan (Realtime with a polling fallback, R7)', () => {
  it('subscribes to the global scan channel', () => {
    const { bridge, stop } = start();
    expect(bridge.subscribe).toHaveBeenCalledTimes(1);
    expect(bridge.channel).toBe(REALTIME_CHANNEL);
    stop();
  });

  it('ignores an event for another scan', async () => {
    const { bridge, refetch, onProgress, stop } = start();
    bridge.send(progress({ scanId: 'scan-2' }));
    await vi.advanceTimersByTimeAsync(REFETCH_GAP_MS * 2);
    expect(onProgress).not.toHaveBeenCalled();
    expect(refetch).not.toHaveBeenCalled();
    stop();
  });

  it('shows the counts of an event at once, also when it arrives as a JSON string', () => {
    const { bridge, onProgress, stop } = start();
    bridge.send(JSON.stringify(progress({ reviewed: 20 })));
    expect(onProgress).toHaveBeenCalledWith(progress({ reviewed: 20 }));
    stop();
  });

  it('refetches once for three events inside one second', async () => {
    const { bridge, refetch, stop } = start();
    bridge.send(progress({ reviewed: 10 }));
    await vi.advanceTimersByTimeAsync(300);
    bridge.send(progress({ reviewed: 20 }));
    await vi.advanceTimersByTimeAsync(300);
    bridge.send(progress({ reviewed: 30 }));
    expect(refetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(REFETCH_GAP_MS);
    expect(refetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(REFETCH_GAP_MS);
    expect(refetch).toHaveBeenCalledTimes(1);
    stop();
  });

  it('polls after 5 s without an event and stops polling when the scan is done', async () => {
    let status: ScanStatus = 'running';
    const { refetch, stop } = start(() => status);
    await vi.advanceTimersByTimeAsync(SILENCE_MS - 1);
    expect(refetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(refetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(refetch).toHaveBeenCalledTimes(2);
    status = 'done';
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(refetch).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(POLL_MS * 4);
    expect(refetch).toHaveBeenCalledTimes(3);
    stop();
  });

  it('does not poll while events keep arriving', async () => {
    const { bridge, refetch, stop } = start();
    for (let i = 1; i <= 4; i += 1) {
      await vi.advanceTimersByTimeAsync(SILENCE_MS - 1000);
      bridge.send(progress({ reviewed: i * 10 }));
    }
    // One refetch per event, each a second after it, and no poll in between.
    await vi.advanceTimersByTimeAsync(REFETCH_GAP_MS);
    expect(refetch).toHaveBeenCalledTimes(4);
    stop();
  });

  it('refetches the final state after a done event and polls no more', async () => {
    const { bridge, refetch, stop } = start(() => 'done');
    bridge.send(progress({ status: 'done', reviewed: 412 }));
    await vi.advanceTimersByTimeAsync(REFETCH_GAP_MS);
    expect(refetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(SILENCE_MS * 4);
    expect(refetch).toHaveBeenCalledTimes(1);
    stop();
  });

  it('unsubscribes and stops every timer on unmount', async () => {
    const { bridge, refetch, stop } = start();
    await vi.advanceTimersByTimeAsync(0);
    bridge.send(progress());
    stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(bridge.unsubscribe).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(SILENCE_MS * 4);
    expect(refetch).not.toHaveBeenCalled();
  });

  it('unsubscribes when unmounted before the subscription is ready', async () => {
    const { bridge, stop } = start();
    stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(bridge.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('logs when the first event arrives, once, for the Task 10 measure', async () => {
    const { bridge, log, stop } = start();
    await vi.advanceTimersByTimeAsync(2500);
    bridge.send(progress());
    bridge.send(progress({ reviewed: 20 }));
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith('nightround first scan event after 2500 ms');
    stop();
  });

  it('keeps polling when the subscription fails', async () => {
    const bridge = fakeBridge();
    bridge.subscribe.mockImplementation(() => Promise.reject(new Error('no realtime')));
    const refetch = vi.fn(async () => 'running' as const);
    const stop = watchScan({
      scanId: 'scan-1',
      subscribe: bridge.subscribe,
      refetch,
      onProgress: vi.fn(),
      log: vi.fn(),
    });
    await vi.advanceTimersByTimeAsync(SILENCE_MS);
    expect(refetch).toHaveBeenCalledTimes(1);
    stop();
  });
});

describe('parseProgress', () => {
  it('reads an object or a JSON string, and refuses anything else', () => {
    expect(parseProgress(progress())).toEqual(progress());
    expect(parseProgress(JSON.stringify(progress({ total: null })))).toEqual(
      progress({ total: null }),
    );
    expect(parseProgress('not json')).toBeNull();
    expect(parseProgress({ scanId: 'scan-1' })).toBeNull();
    expect(parseProgress(null)).toBeNull();
  });

  it('reads skipped, and an event from before Plan 5 without it as 0 (R16)', () => {
    const base = {
      scanId: 's1',
      seq: 3,
      status: 'running',
      total: 412,
      reviewed: 180,
      evaluated: 2,
      candidates: 5,
      held: 1,
    };
    expect(parseProgress({ ...base, skipped: 2 })?.skipped).toBe(2);
    expect(parseProgress(base)?.skipped).toBe(0);
    expect(parseProgress({ ...base, skipped: 'two' })).toBeNull();
  });
});
