import type { DeterminationRecord } from '@nightround/contract';
import { z } from 'zod';
import { REVIEWER_REQUIRED } from './copy';
import {
  DECISION_OUTCOMES,
  REGIME_LABEL,
  REGIMES,
  type Regime,
  type ReportabilityDecision,
} from './reporting';

export const MAX_REFERENCE = 100;
export const MAX_DECISION_RATIONALE = 1000;

/** What a refused reportability decision says (spec 2026-12-11, the reportability record). */
export const DECISION_ERRORS = {
  regime: 'Choose FDA or EU MDR.',
  outcome: 'Choose Reported, Not reportable or Not applicable.',
  reportedOn: 'Give the date the report was sent, as YYYY-MM-DD.',
  reference: `A reference is at most ${MAX_REFERENCE} characters.`,
  rationale: 'Give the rationale for not reporting.',
  rationaleLength: 'A rationale is at most 1,000 characters.',
  determination: 'Reload the panel and try again.',
  notFlagged:
    'Reportability is recorded only for a complaint with an adverse-event fact of YES or UNKNOWN.',
  stale:
    'The determination changed since this panel loaded. Reload it and check the clocks before you record reportability.',
  regimeOff: (label: string) =>
    `Nightround does not track ${label} reporting on this site. An admin can add it under Reporting regimes.`,
  beforeDayZero: (dayZero: string) => `The report date cannot be before day 0 (${dayZero}).`,
  future: 'The report date cannot be in the future.',
} as const;

/** A blank optional field reads as absent; text is trimmed. */
const optionalText = (max: number, message: string) =>
  z.preprocess((value) => {
    if (value === null || value === undefined) return undefined;
    if (typeof value !== 'string') return value;
    return value.trim() === '' ? undefined : value.trim();
  }, z.string(message).max(max, message).optional());

export const ReportabilityInputSchema = z
  .object({
    determinationId: z.string(DECISION_ERRORS.determination).min(1).max(64),
    regime: z.enum(REGIMES, DECISION_ERRORS.regime),
    outcome: z.enum(DECISION_OUTCOMES, DECISION_ERRORS.outcome),
    reportedOn: z.preprocess(
      (value) => (value === '' || value === null ? undefined : value),
      z.iso.date(DECISION_ERRORS.reportedOn).optional(),
    ),
    reference: optionalText(MAX_REFERENCE, DECISION_ERRORS.reference),
    rationale: optionalText(MAX_DECISION_RATIONALE, DECISION_ERRORS.rationaleLength),
  })
  .superRefine((value, ctx) => {
    if (value.outcome === 'REPORTED' && !value.reportedOn) {
      ctx.addIssue({ code: 'custom', path: ['reportedOn'], message: DECISION_ERRORS.reportedOn });
    }
    if (value.outcome === 'NOT_REPORTABLE' && !value.rationale) {
      ctx.addIssue({ code: 'custom', path: ['rationale'], message: DECISION_ERRORS.rationale });
    }
  });
export type ReportabilityInput = z.infer<typeof ReportabilityInputSchema>;

/** Why this person cannot record this decision now; null when they can. */
export function decisionError(
  input: ReportabilityInput,
  ctx: {
    isReviewer: boolean;
    latest: DeterminationRecord | null;
    regimes: readonly Regime[];
    today: string;
  },
): string | null {
  if (!ctx.isReviewer) return REVIEWER_REQUIRED;
  const latest = ctx.latest;
  if (latest?.outcome !== 'COMPLAINT' || !latest.reportabilityFlag) {
    return DECISION_ERRORS.notFlagged;
  }
  if (input.determinationId !== latest.id) return DECISION_ERRORS.stale;
  if (!ctx.regimes.includes(input.regime)) {
    return DECISION_ERRORS.regimeOff(REGIME_LABEL[input.regime]);
  }
  if (input.outcome === 'REPORTED' && input.reportedOn) {
    if (input.reportedOn < latest.dayZero) return DECISION_ERRORS.beforeDayZero(latest.dayZero);
    if (input.reportedOn > ctx.today) return DECISION_ERRORS.future;
  }
  return null;
}

/** The row to append: only the fields of its outcome are kept. */
export function buildDecision(
  input: ReportabilityInput,
  meta: { id: string; issueKey: string; decidedBy: string; decidedAt: string },
): ReportabilityDecision {
  const reported = input.outcome === 'REPORTED';
  return {
    id: meta.id,
    issueKey: meta.issueKey,
    determinationId: input.determinationId,
    regime: input.regime,
    outcome: input.outcome,
    reportedOn: reported ? (input.reportedOn ?? null) : null,
    reference: reported ? (input.reference ?? null) : null,
    rationale: reported ? null : (input.rationale ?? null),
    decidedBy: meta.decidedBy,
    decidedAt: meta.decidedAt,
  };
}
