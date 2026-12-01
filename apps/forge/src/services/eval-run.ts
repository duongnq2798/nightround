import { type EvalCase, type EvalRow, type TriageResult, triage } from '@nightround/screening';
import type { EvalReport } from '../api-types';
import { utcDay } from '../domain/budget';
import { withDetail } from '../domain/eval-detail';
import { summarizeEval } from '../domain/eval-summary';
import type { EvalJob } from '../domain/jobs';
import type { Deps } from '../ports';

/**
 * Plan 1 handoff: measure the live path with runEval(cases, {llm, llmPolicy: 'always'}) and
 * count fallback reasons. Not capped, but every call is recorded in llm_usage.
 */
export async function runEvalJob(
  job: EvalJob,
  cases: EvalCase[],
  deps: Pick<Deps, 'llm' | 'usage' | 'reports' | 'clock' | 'log'>,
): Promise<EvalReport> {
  const startedAt = deps.clock();
  const llm = await deps.llm.create();
  // Same mapping as runEval in packages/screening, but each TriageResult is kept for the detail.
  const results: TriageResult[] = [];
  const baseRows: EvalRow[] = [];
  for (const c of cases) {
    const result = await triage(c.segments, { llm, llmPolicy: 'always' });
    results.push(result);
    baseRows.push({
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
  const rows = withDetail(baseRows, results, cases, job.set);
  await deps.usage.add(utcDay(startedAt), {
    calls: llm.calls,
    inputTokens: llm.inputTokens,
    outputTokens: llm.outputTokens,
  });
  const report = summarizeEval({
    runId: job.runId,
    set: job.set,
    model: llm.model,
    startedAt: startedAt.toISOString(),
    finishedAt: deps.clock().toISOString(),
    rows,
    llmCalls: llm.calls,
    inputTokens: llm.inputTokens,
    outputTokens: llm.outputTokens,
    callMs: llm.callMs,
  });
  await deps.reports.save(report);
  deps.log.info('eval finished', {
    runId: job.runId,
    set: job.set,
    total: report.metrics.total,
    llmCalls: llm.calls,
  });
  return report;
}
