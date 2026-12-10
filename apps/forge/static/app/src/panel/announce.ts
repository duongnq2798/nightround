import type { Outcome, Verdict } from '@nightround/contract';
import type { Regime } from '../../../../src/domain/reporting';
import { verdictLabel } from '../shared/labels';
import { REPORTING } from '../shared/reporting-labels';

/** The parts of the panel state its status region reads. PanelState fits this shape. */
export interface Snapshot {
  pending: boolean;
  triage: { at: string; verdict: Verdict } | null;
  determination: { recordId: string; outcome: Outcome } | null;
  reporting?: { decisions: { regime: Regime; decision: { decidedAt: string } | null }[] };
}

/** The regime whose current decision is new since the last state, if any (M3). */
function newDecision(before: Snapshot, after: Snapshot): Regime | null {
  const earlier = new Map(
    (before.reporting?.decisions ?? []).map((row) => [row.regime, row.decision?.decidedAt]),
  );
  const changed = (after.reporting?.decisions ?? []).find(
    (row) => row.decision && row.decision.decidedAt !== earlier.get(row.regime),
  );
  return changed?.regime ?? null;
}

/**
 * What the panel's status region says after a state change (WCAG 4.1.3): a triage that starts, a
 * suggestion that arrives, a determination or a reportability decision that is recorded. Nothing
 * on the first paint, and nothing when a poll brings back the same state.
 */
export function announcement(before: Snapshot | null, after: Snapshot): string {
  if (!before) return '';
  const record = after.determination;
  if (record && record.recordId !== before.determination?.recordId) {
    return `Determination recorded: ${record.outcome === 'COMPLAINT' ? 'Complaint' : 'Not a complaint'}.`;
  }
  const decided = newDecision(before, after);
  if (decided) return REPORTING.recorded(decided);
  if (after.triage && after.triage.at !== before.triage?.at) {
    return `New triage suggestion: ${verdictLabel(after.triage.verdict)}.`;
  }
  if (after.pending && !before.pending) return 'Triage is running.';
  return '';
}
