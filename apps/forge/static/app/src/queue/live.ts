// Live progress for a running night round (R7): Forge Realtime, with polling when it goes quiet.
// The bridge is passed in, so Vitest drives this file with a fake one (test/ui/live.test.ts).
import { REALTIME_CHANNEL } from '../../../../src/keys';
import type { ScanProgress, ScanStatus } from '../../../../src/ports';

/** A burst of events becomes one refetch, a second after its first event. */
export const REFETCH_GAP_MS = 1000;
/** With no event for this long while the round runs, the page starts polling... */
export const SILENCE_MS = 5000;
/** ...every this often, until an event arrives or the round ends (spec §9). */
export const POLL_MS = 5000;

const STATUSES: readonly ScanStatus[] = ['running', 'done', 'partial', 'failed'];

/** realtime.subscribeGlobal from @forge/bridge, as this file uses it. */
export type Subscribe = (
  channel: string,
  callback: (payload: unknown, error?: Error) => unknown,
) => Promise<{ unsubscribe: () => Promise<void> }>;

export interface WatchOptions {
  scanId: string;
  subscribe: Subscribe;
  /** Reads the page state again; resolves with this scan's status, or null when it is not the latest. */
  refetch: () => Promise<ScanStatus | null>;
  /** An event's counts, shown at once without waiting for the refetch. */
  onProgress: (progress: ScanProgress) => void;
  /** Date.now() when the user pressed Start, for the first event's log line. */
  since?: number;
  log?: (line: string) => void;
}

const isCount = (value: unknown) => typeof value === 'number' && Number.isFinite(value);

/** A Realtime payload (an object or a JSON string) as scan progress, or null when it is not one. */
export function parseProgress(payload: unknown): ScanProgress | null {
  let value = payload;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (typeof value !== 'object' || value === null) return null;
  const p = value as Record<string, unknown>;
  if (typeof p.scanId !== 'string' || !STATUSES.includes(p.status as ScanStatus)) return null;
  if (!(p.total === null || isCount(p.total))) return null;
  for (const key of ['seq', 'reviewed', 'evaluated', 'candidates', 'held']) {
    if (!isCount(p[key])) return null;
  }
  if (p.skipped !== undefined && !isCount(p.skipped)) return null;
  return {
    scanId: p.scanId,
    seq: p.seq as number,
    status: p.status as ScanStatus,
    total: p.total as number | null,
    reviewed: p.reviewed as number,
    evaluated: p.evaluated as number,
    candidates: p.candidates as number,
    held: p.held as number,
    skipped: (p.skipped as number | undefined) ?? 0,
  };
}

/**
 * Follows one running scan. Events for other scans are ignored (the channel is global). Each burst
 * of events for this scan becomes one refetch, so the page asks at most once a second. With no
 * event for SILENCE_MS the page polls every POLL_MS until an event arrives or the round ends.
 * Returns the stop function: it unsubscribes and clears every timer.
 */
export function watchScan(options: WatchOptions): () => void {
  const since = options.since ?? Date.now();
  const log = options.log ?? ((line: string) => console.info(line));
  let stopped = false;
  let running = true;
  let heard = false;
  let refetchTimer: ReturnType<typeof setTimeout> | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;

  const clearPoll = () => {
    if (pollTimer !== null) clearTimeout(pollTimer);
    pollTimer = null;
  };

  const refetch = async () => {
    try {
      const status = await options.refetch();
      if (status !== 'running') {
        running = false;
        clearPoll();
      }
    } catch {
      // The page shows its own error; the next event or poll tries again.
    }
  };

  const poll = async () => {
    pollTimer = null;
    if (stopped || !running) return;
    await refetch();
    if (!stopped && running && pollTimer === null) pollTimer = setTimeout(poll, POLL_MS);
  };

  /** Silence from now on starts the polling after SILENCE_MS. */
  const armPoll = () => {
    clearPoll();
    if (!stopped && running) pollTimer = setTimeout(poll, SILENCE_MS);
  };

  const scheduleRefetch = () => {
    if (refetchTimer !== null) return;
    refetchTimer = setTimeout(() => {
      refetchTimer = null;
      if (!stopped) void refetch();
    }, REFETCH_GAP_MS);
  };

  const onEvent = (payload: unknown, error?: Error) => {
    if (stopped || error) return;
    const progress = parseProgress(payload);
    if (!progress || progress.scanId !== options.scanId) return;
    if (!heard) {
      heard = true;
      // Measured live in Task 10: the first Realtime event after Start (budget 10 s).
      log(`nightround first scan event after ${Date.now() - since} ms`);
    }
    options.onProgress(progress);
    if (progress.status === 'running') {
      armPoll();
    } else {
      running = false;
      clearPoll();
    }
    scheduleRefetch();
  };

  const subscription = options.subscribe(REALTIME_CHANNEL, onEvent);
  subscription.catch(() => {
    // No Realtime: the polling below carries the progress.
  });
  armPoll();

  return () => {
    stopped = true;
    clearPoll();
    if (refetchTimer !== null) clearTimeout(refetchTimer);
    refetchTimer = null;
    subscription.then((s) => s.unsubscribe()).catch(() => undefined);
  };
}
