import type { Verdict } from '@nightround/contract';
import { z } from 'zod';
import type { FallbackReason } from './merge.js';
import { type TriageOptions, triage } from './triage.js';

export const EvalCaseSchema = z.object({
  id: z.string().min(1),
  label: z.enum(['complaint', 'not_complaint']),
  harm: z.boolean(),
  scenario: z.string(),
  segments: z
    .array(
      z.object({
        source: z.string().min(1),
        text: z.string(),
        author: z.string().optional(),
        at: z.string().optional(),
      }),
    )
    .min(1),
});
export type EvalCase = z.infer<typeof EvalCaseSchema>;

export interface EvalRow {
  id: string;
  label: EvalCase['label'];
  harm: boolean;
  scenario: string;
  verdict: Verdict;
  /** `verdict !== 'unlikely'`: a `possible` verdict counts as flagged. */
  flagged: boolean;
  mode: 'hybrid' | 'rules-only';
  /** Why the result is rules only; null for a hybrid result. */
  fallbackReason: FallbackReason | null;
}

export interface EvalMetrics {
  total: number;
  complaints: number;
  nonComplaints: number;
  tp: number;
  fn: number;
  fp: number;
  tn: number;
  recall: number | null;
  falseAlarmRate: number | null;
  precision: number | null;
  harmRecall: number | null;
}

const ratio = (a: number, b: number) => (b === 0 ? null : a / b);

/**
 * Confusion counts and rates over evaluated rows. A row is flagged when `verdict !== 'unlikely'`,
 * so `possible` counts as flagged. `harmRecall` covers only complaint rows with `harm: true`.
 * A rate whose denominator is zero is null.
 */
export function computeMetrics(rows: EvalRow[]): EvalMetrics {
  const complaints = rows.filter((r) => r.label === 'complaint');
  const others = rows.filter((r) => r.label === 'not_complaint');
  const tp = complaints.filter((r) => r.flagged).length;
  const fp = others.filter((r) => r.flagged).length;
  const harmComplaints = complaints.filter((r) => r.harm);
  return {
    total: rows.length,
    complaints: complaints.length,
    nonComplaints: others.length,
    tp,
    fn: complaints.length - tp,
    fp,
    tn: others.length - fp,
    recall: ratio(tp, complaints.length),
    falseAlarmRate: ratio(fp, others.length),
    precision: ratio(tp, tp + fp),
    harmRecall: ratio(harmComplaints.filter((r) => r.flagged).length, harmComplaints.length),
  };
}

export async function runEval(
  cases: EvalCase[],
  options: TriageOptions = {},
): Promise<{ rows: EvalRow[]; metrics: EvalMetrics }> {
  const rows: EvalRow[] = [];
  for (const c of cases) {
    const result = await triage(c.segments, options);
    rows.push({
      id: c.id,
      label: c.label,
      harm: c.harm,
      scenario: c.scenario,
      verdict: result.verdict,
      flagged: result.verdict !== 'unlikely',
      mode: result.mode,
      fallbackReason: result.fallbackReason,
    });
  }
  return { rows, metrics: computeMetrics(rows) };
}

/** Rows per fallback reason. A hybrid row (fallbackReason null) counts under 'none'. */
export function countFallbacks(rows: EvalRow[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const reason = row.fallbackReason ?? 'none';
    counts[reason] = (counts[reason] ?? 0) + 1;
  }
  return counts;
}
