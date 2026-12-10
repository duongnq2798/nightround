import type { DeterminationRecord } from '@nightround/contract';
import { type Regime, type ReportabilityDecision, reportingView } from '../../domain/reporting';
import type { Deps } from '../../ports';
import { MAX_RATIONALE_CHARS, namesAsUser } from './input';
import type { ClockItem, ReportabilityItem } from './types';

/** Spec 2026-12-11: what an answer with clocks adds to its note. */
export const CLOCKS_NOTE =
  'Each clock is the date a deadline would fall on if the event is reportable, counted from day 0 with its rule; dates are in UTC. A clock with a condition (conditional: true) applies only if its condition does: it is never overdue and never the nearest deadline. A person decides whether the event is reportable; Nightround draws no conclusion about reporting obligations.';

/** An answer's note, with the clocks sentence when the answer carries clocks. */
export const withClocksNote = (note: string, clocks: readonly ClockItem[]) =>
  clocks.length > 0 ? `${CLOCKS_NOTE} ${note}` : note;

/**
 * The clocks of one request and the current decision per regime of the setting, names read as
 * the caller (R2). Empty lists unless the newest determination is a flagged complaint.
 */
export async function reportingAnswer(
  latest: DeterminationRecord | null,
  decisions: readonly ReportabilityDecision[],
  regimes: readonly Regime[],
  today: string,
  deps: Deps,
  names?: Map<string, string | null>,
): Promise<{ clocks: ClockItem[]; reportability: ReportabilityItem[] }> {
  const view = reportingView(latest, decisions, regimes, today);
  const known =
    names ??
    (await namesAsUser(
      view.regimes.map((row) => row.decision?.decidedBy ?? null),
      deps,
    ));
  return {
    clocks: view.clocks,
    reportability: view.regimes.map(({ regime, decision }) => ({
      regime,
      outcome: decision?.outcome ?? 'NONE',
      reportedOn: decision?.reportedOn ?? null,
      reference: decision?.reference ?? null,
      rationale: decision?.rationale?.slice(0, MAX_RATIONALE_CHARS) ?? null,
      decidedBy: decision ? (known.get(decision.decidedBy) ?? null) : null,
      decidedAt: decision?.decidedAt ?? null,
    })),
  };
}
