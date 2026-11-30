import type { EvalRow } from '@nightround/screening';
import { describe, expect, it } from 'vitest';
import { p95, summarizeEval } from '../../src/domain/eval-summary';

const row = (id: string, flagged: boolean): EvalRow => ({
  id,
  label: 'complaint',
  harm: false,
  scenario: 'secret scenario text',
  verdict: flagged ? 'possible' : 'unlikely',
  flagged,
  mode: 'hybrid',
  fallbackReason: null,
});

const input = (set: 'dev' | 'blind') => ({
  runId: 'r1',
  set,
  model: 'claude-haiku-5-5',
  startedAt: '2026-11-30T03:00:00.000Z',
  finishedAt: '2026-11-30T03:05:00.000Z',
  rows: [row('B07', true), row('B11', false)],
  llmCalls: 2,
  inputTokens: 900,
  outputTokens: 400,
  callMs: [1000, 3000],
});

describe('summarizeEval', () => {
  it('keeps per-case rows for a dev set', () => {
    const report = summarizeEval(input('dev'));
    expect(report.rows).toHaveLength(2);
    expect(report.metrics.recall).toBe(0.5);
    expect(report.fallbacks).toEqual({ none: 2 });
  });
  it('reports aggregates only for the blind set', () => {
    const report = summarizeEval(input('blind'));
    expect('rows' in report).toBe(false);
    const json = JSON.stringify(report);
    expect(json).not.toContain('B07');
    expect(json).not.toContain('secret scenario');
    expect(report.metrics.total).toBe(2);
  });
});

describe('p95', () => {
  it('takes the 95th percentile and is null for no data', () => {
    expect(p95([])).toBeNull();
    expect(p95(Array.from({ length: 100 }, (_, i) => i + 1))).toBe(95);
    expect(p95([5])).toBe(5);
  });
});
