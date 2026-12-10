import { z } from 'zod';
import { DECISION_OUTCOMES, REGIMES, type ReportabilityDecision } from './reporting';

/** Spec 2026-12-11 `reportability_decision` columns, in insert order. */
export const REPORTABILITY_COLUMNS = [
  'id',
  'issue_key',
  'determination_id',
  'regime',
  'outcome',
  'reported_on',
  'reference',
  'rationale',
  'decided_by',
  'decided_at',
] as const;

export type ReportabilityRow = Record<(typeof REPORTABILITY_COLUMNS)[number], string | null>;

export function toRow(decision: ReportabilityDecision): ReportabilityRow {
  return {
    id: decision.id,
    issue_key: decision.issueKey,
    determination_id: decision.determinationId,
    regime: decision.regime,
    outcome: decision.outcome,
    reported_on: decision.reportedOn,
    reference: decision.reference,
    rationale: decision.rationale,
    decided_by: decision.decidedBy,
    decided_at: decision.decidedAt,
  };
}

const text = (value: unknown) => (value === null || value === undefined ? null : String(value));

const DecisionSchema = z.object({
  id: z.string(),
  issueKey: z.string(),
  determinationId: z.string(),
  regime: z.enum(REGIMES),
  outcome: z.enum(DECISION_OUTCOMES),
  reportedOn: z.string().nullable(),
  reference: z.string().nullable(),
  rationale: z.string().nullable(),
  decidedBy: z.string(),
  decidedAt: z.string(),
});

export function fromRow(row: Record<string, unknown>): ReportabilityDecision {
  return DecisionSchema.parse({
    id: String(row.id),
    issueKey: String(row.issue_key),
    determinationId: String(row.determination_id),
    regime: row.regime,
    outcome: row.outcome,
    reportedOn: text(row.reported_on),
    reference: text(row.reference),
    rationale: text(row.rationale),
    decidedBy: String(row.decided_by),
    decidedAt: String(row.decided_at),
  });
}
