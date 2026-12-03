// The sweep's model: one mark per reviewed request, in scan order (ruling 3). No DOM, so Vitest
// checks it (test/ui/sweep.test.ts), the ADS tokens included, in both Jira themes.
import type { ScanView } from '../../../../src/api-types';
import type { ScanProgress } from '../../../../src/ports';
import type { Counts } from './queue-labels';

export type MarkState = 'pending' | 'quiet' | 'complaint' | 'held';

/**
 * One colour role per meaning (dataviz, emphasis form): the possible complaints carry the strong
 * highlight, the held harm mentions a second one, and the reviewed rest settles into a quiet tone,
 * paler than the marks not reviewed yet. Shape repeats the meaning, so colour is never the only
 * signal: a complaint mark is full height, a held one two thirds, every other mark a short stub.
 */
export const SWEEP_TOKENS = {
  complaint: 'color.chart.danger',
  held: 'color.chart.discovery',
  pending: 'color.chart.neutral',
  quiet: 'color.background.accent.gray.subtler',
} as const satisfies Record<MarkState, string>;

/** The surface under the marks (the scan card, src/queue/Progress.tsx). */
export const SWEEP_SURFACE = 'elevation.surface.sunken';

/** One mark's change (index.html nr-mark-*); a change wave adds at most STAGGER_MS of delay. */
export const MARK_MS = 220;
export const STAGGER_MS = 80;

/** The state of every mark; nothing is drawn until the total is real. */
export function markStates(
  total: number | null,
  reviewed: number,
  findings: readonly { position: number; held: boolean }[],
): MarkState[] {
  if (!total || total <= 0) return [];
  const states: MarkState[] = Array.from({ length: total }, (_, i) =>
    i < reviewed ? 'quiet' : 'pending',
  );
  for (const finding of findings) {
    if (Number.isInteger(finding.position) && finding.position >= 0 && finding.position < total) {
      states[finding.position] = finding.held ? 'held' : 'complaint';
    }
  }
  return states;
}

/**
 * The marks that changed since the last drawing, in scan order. None on the first paint and none
 * when the strip itself changed length, so a finished round loads still.
 */
export function freshMarks(
  before: readonly MarkState[] | null,
  after: readonly MarkState[],
): number[] {
  if (!before || before.length !== after.length) return [];
  const fresh: number[] = [];
  after.forEach((state, i) => {
    if (state !== before[i]) fresh.push(i);
  });
  return fresh;
}

/** The delay of the order-th changed mark out of count: a short wave in scan order. */
export function staggerMs(order: number, count: number): number {
  if (count <= 1) return 0;
  return Math.round((Math.min(order, count - 1) * STAGGER_MS) / (count - 1));
}

/**
 * The counts to show. While a round runs, a Realtime event for the same scan that is ahead of the
 * saved counters wins (the scan saves its counters once per batch of 50, and publishes every 10).
 */
export function currentCounts(scan: ScanView, live: ScanProgress | null): Counts {
  const saved: Counts = {
    total: scan.total,
    reviewed: scan.reviewed,
    skipped: scan.skipped,
    evaluated: scan.evaluated,
    candidates: scan.candidates,
    held: scan.held,
  };
  if (!live || live.scanId !== scan.id || scan.status !== 'running') return saved;
  if (live.reviewed < scan.reviewed) return saved;
  return {
    total: live.total ?? scan.total,
    reviewed: live.reviewed,
    skipped: live.skipped,
    evaluated: live.evaluated,
    candidates: live.candidates,
    held: live.held,
  };
}
