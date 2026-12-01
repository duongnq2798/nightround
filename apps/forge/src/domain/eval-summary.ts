import { computeMetrics, countFallbacks } from '@nightround/screening';
import type { EvalReport } from '../api-types';
import type { DetailedRow } from './eval-detail';

export function p95(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)] ?? null;
}

/** The measurement report. For the blind set it keeps aggregates only: no ids, no scenarios. */
export function summarizeEval(input: {
  runId: string;
  set: EvalReport['set'];
  model: string;
  startedAt: string;
  finishedAt: string;
  rows: DetailedRow[];
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  callMs: number[];
}): EvalReport {
  const report: EvalReport = {
    runId: input.runId,
    set: input.set,
    model: input.model,
    startedAt: input.startedAt,
    finishedAt: input.finishedAt,
    metrics: computeMetrics(input.rows),
    fallbacks: countFallbacks(input.rows),
    llmCalls: input.llmCalls,
    inputTokens: input.inputTokens,
    outputTokens: input.outputTokens,
    p95CallMs: p95(input.callMs),
  };
  if (input.set !== 'blind') report.rows = input.rows;
  return report;
}
