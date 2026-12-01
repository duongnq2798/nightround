import type { EvalCase, EvalRow, TriageResult } from '@nightround/screening';
import { describe, expect, it } from 'vitest';
import { withDetail } from '../../src/domain/eval-detail';
import { summarizeEval } from '../../src/domain/eval-summary';

const mkCase = (id: string, text: string): EvalCase => ({
  id,
  label: 'not_complaint',
  harm: false,
  scenario: 's',
  segments: [{ source: 'description', text }],
});

const mkRow = (id: string, verdict: EvalRow['verdict'], mode: EvalRow['mode']): EvalRow => ({
  id,
  label: 'not_complaint',
  harm: false,
  scenario: 's',
  verdict,
  flagged: verdict !== 'unlikely',
  mode,
  fallbackReason: mode === 'hybrid' ? null : 'no-llm',
});

const mkResult = (
  verdict: TriageResult['verdict'],
  mode: TriageResult['mode'],
  rationale: string | null,
  quote: string | null,
): TriageResult => ({
  verdict,
  score: 0,
  harmSignal: false,
  howTo: false,
  categories: [],
  evidence: quote ? [{ quote, source: 'description' } as TriageResult['evidence'][number]] : [],
  ae: null,
  rationale,
  mode,
  model: null,
  rulesVersion: 'x',
  fallbackReason: null,
  llmVerdict: mode === 'hybrid' ? verdict : null,
});

const cases = [
  mkCase('A', 'The cartridge leaked twice this week.'),
  mkCase('B', 'How do I change the alarm volume?'),
  mkCase('C', 'He went to the emergency room after the fall.'),
];

describe('withDetail', () => {
  it('attaches detail to flagged rows only', () => {
    const rows = [
      mkRow('A', 'likely', 'hybrid'),
      mkRow('B', 'unlikely', 'hybrid'),
      mkRow('C', 'possible', 'rules-only'),
    ];
    const results = [
      mkResult('likely', 'hybrid', 'Reports a leak.', 'cartridge leaked'),
      mkResult('unlikely', 'hybrid', null, null),
      mkResult('possible', 'rules-only', null, null),
    ];
    const out = withDetail(rows, results, cases, 'dev2');
    expect(out[0]?.detail).toEqual({
      rulesVerdict: 'possible',
      rulesHarm: false,
      llmVerdict: 'likely',
      rationale: 'Reports a leak.',
      quote: 'cartridge leaked',
    });
    expect(out[1]?.detail).toBeUndefined();
    expect(out[2]?.detail).toMatchObject({
      rulesVerdict: 'possible',
      rulesHarm: true,
      llmVerdict: null,
      rationale: null,
      quote: null,
    });
  });
  it('reports the model own verdict, not the merged one', () => {
    const merged = {
      ...mkResult('possible', 'hybrid', 'Harm only.', 'ER'),
      llmVerdict: 'unlikely' as const,
    };
    const out = withDetail([mkRow('C', 'possible', 'hybrid')], [merged], cases, 'dev2');
    expect(out[0]?.detail?.llmVerdict).toBe('unlikely');
  });
  it('leaves blind rows untouched, and summarizeEval still drops them', () => {
    const rows = [mkRow('A', 'likely', 'hybrid')];
    const out = withDetail(rows, [mkResult('likely', 'hybrid', 'r', 'q')], cases, 'blind');
    expect(out).toEqual(rows);
    expect(out[0]).not.toHaveProperty('detail');
    const report = summarizeEval({
      runId: 'r',
      set: 'blind',
      model: 'm',
      startedAt: 's',
      finishedAt: 'f',
      rows: out,
      llmCalls: 0,
      inputTokens: 0,
      outputTokens: 0,
      callMs: [],
    });
    expect(report.rows).toBeUndefined();
  });
  it('cuts rationale and quote to 300 characters', () => {
    const long = 'x'.repeat(500);
    const out = withDetail(
      [mkRow('A', 'likely', 'hybrid')],
      [mkResult('likely', 'hybrid', long, long)],
      cases,
      'dev',
    );
    expect(out[0]?.detail?.rationale).toHaveLength(300);
    expect(out[0]?.detail?.quote).toHaveLength(300);
  });
});
