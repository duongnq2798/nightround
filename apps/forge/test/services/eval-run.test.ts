import { describe, expect, it } from 'vitest';
import { runEvalJob } from '../../src/services/eval-run';
import { fakeDeps, reply } from '../fakes';

const cases = [
  {
    id: 'D1',
    label: 'complaint' as const,
    harm: false,
    scenario: 'leak',
    segments: [{ source: 'description', text: 'The cartridge leaked twice this week.' }],
  },
  {
    id: 'D2',
    label: 'not_complaint' as const,
    harm: false,
    scenario: 'how-to',
    segments: [{ source: 'description', text: 'How do I change the alarm volume?' }],
  },
];

describe('runEvalJob', () => {
  it('measures the live path, records usage and saves the report', async () => {
    const f = fakeDeps();
    f.llm.replies = () => [
      reply({
        assessment: 'likely',
        categories: ['quality'],
        evidence: [{ quote: 'The cartridge leaked twice', source: 'description' }],
      }),
      reply(),
    ];
    const report = await runEvalJob({ runId: 'r1', set: 'dev', startedBy: 'acc' }, cases, f.deps);
    expect(report.metrics).toMatchObject({ total: 2, complaints: 1, tp: 1 });
    expect(report.fallbacks).toEqual({ none: 2 });
    expect(report.llmCalls).toBe(2);
    expect(report.rows).toHaveLength(2);
    expect(await f.usage.callsOn('2026-11-30')).toBe(2);
    expect(f.reports.reports[0]?.runId).toBe('r1');
  });
  it('attaches detail to flagged rows of a dev set only', async () => {
    const f = fakeDeps();
    f.llm.replies = () => [
      reply({
        assessment: 'likely',
        categories: ['quality'],
        evidence: [{ quote: 'The cartridge leaked twice', source: 'description' }],
      }),
      reply(),
    ];
    const report = await runEvalJob({ runId: 'r3', set: 'dev2', startedBy: 'acc' }, cases, f.deps);
    expect(report.rows?.[0]?.detail).toMatchObject({
      rulesVerdict: 'possible',
      llmVerdict: 'likely',
      quote: 'The cartridge leaked twice',
    });
    expect(report.rows?.[1]?.detail).toBeUndefined();
  });
  it('keeps no rows for the blind set', async () => {
    const f = fakeDeps();
    f.llm.replies = () => [reply(), reply()];
    const report = await runEvalJob({ runId: 'r2', set: 'blind', startedBy: 'acc' }, cases, f.deps);
    expect(report.rows).toBeUndefined();
    expect(JSON.stringify(f.reports.reports)).not.toContain('D1');
  });
});
