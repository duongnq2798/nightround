import type { DeterminationRecord } from '@nightround/contract';
import type { DemoTicket } from './demo/dataset';
import { buildRecord } from './determination';
import type { TransitionOption } from './safety-net';

/** Requests created per resolver call; one bulk-create call takes at most 50 (spec §7). */
export const DEMO_BATCH = 20;

const DAY_MS = 86_400_000;

/** ceil(418 / 20) = 21. */
export function demoBatches(total: number): number {
  return Math.ceil(total / DEMO_BATCH);
}

/** The requests of one batch. Batches are numbered from 1; a number outside 1..demoBatches is empty. */
export function batchSlice(dataset: DemoTicket[], batch: number): DemoTicket[] {
  if (!Number.isInteger(batch) || batch < 1) return [];
  return dataset.slice((batch - 1) * DEMO_BATCH, batch * DEMO_BATCH);
}

const daysAgo = (now: Date, days: number) => new Date(now.getTime() - days * DAY_MS);

/**
 * The record of a seeded determined complaint, as a reviewer made it: path 'reviewer', triage mode
 * 'hybrid', day 0 the load date minus `dayZeroDaysAgo`, decided the day after day 0 (never in the
 * future).
 */
export function seededRecord(
  ticket: DemoTicket,
  issueKey: string,
  ctx: { id: string; decidedBy: string; now: Date },
): DeterminationRecord {
  const d = ticket.determination;
  if (!d) throw new Error(`${ticket.seedId} has no determination`);
  return buildRecord(
    {
      issueKey,
      outcome: 'COMPLAINT',
      path: 'reviewer',
      allegationQuote: d.allegationQuote,
      categories: d.categories,
      ae: d.ae,
      dayZero: daysAgo(ctx.now, d.dayZeroDaysAgo).toISOString().slice(0, 10),
      dayZeroSource: 'Demo data: date the complaint was received',
      rationale: d.rationale,
    },
    {
      id: ctx.id,
      decidedBy: ctx.decidedBy,
      decidedAt: daysAgo(ctx.now, Math.max(0, d.dayZeroDaysAgo - 1)).toISOString(),
      triageMode: 'hybrid',
      supersedesId: null,
    },
  );
}

/** A done-category transition, preferring one whose name does not match /cancel/i. */
export function pickDoneTransition(options: TransitionOption[]): TransitionOption | null {
  const done = options.filter((t) => t.toCategory === 'done');
  return done.find((t) => !/cancel/i.test(t.name)) ?? done[0] ?? null;
}
