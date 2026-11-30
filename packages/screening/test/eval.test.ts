import { computeMetrics, countFallbacks, type EvalRow, runEval } from '@nightround/screening';
import { describe, expect, it } from 'vitest';

const row = (id: string, label: EvalRow['label'], flagged: boolean, harm = false): EvalRow => ({
  id,
  label,
  harm,
  scenario: '',
  verdict: flagged ? 'possible' : 'unlikely',
  flagged,
  mode: 'rules-only',
  fallbackReason: null,
});

describe('computeMetrics', () => {
  it('computes recall, false alarm rate and precision', () => {
    const m = computeMetrics([
      row('a', 'complaint', true, true),
      row('b', 'complaint', false, true),
      row('c', 'not_complaint', true),
      row('d', 'not_complaint', false),
      row('e', 'not_complaint', false),
    ]);
    expect(m).toMatchObject({
      tp: 1,
      fn: 1,
      fp: 1,
      tn: 2,
      recall: 0.5,
      precision: 0.5,
      harmRecall: 0.5,
    });
    expect(m.falseAlarmRate).toBeCloseTo(1 / 3);
  });
  it('returns null for empty denominators', () => {
    expect(computeMetrics([]).recall).toBeNull();
  });
  it('leaves precision null when nothing is flagged', () => {
    const m = computeMetrics([row('a', 'complaint', false), row('b', 'not_complaint', false)]);
    expect(m).toMatchObject({ recall: 0, precision: null, falseAlarmRate: 0 });
  });
  it('leaves harmRecall null when no complaint has harm, ignoring harm on non-complaints', () => {
    const m = computeMetrics([
      row('a', 'complaint', true, false),
      row('b', 'not_complaint', true, true),
    ]);
    expect(m.harmRecall).toBeNull();
  });
});

describe('runEval', () => {
  it('screens every case', async () => {
    const { rows } = await runEval([
      {
        id: 'x',
        label: 'complaint',
        harm: false,
        scenario: 's',
        segments: [{ source: 'description', text: 'It leaked.' }],
      },
    ]);
    expect(rows[0]).toMatchObject({ id: 'x', flagged: true });
  });
});

describe('countFallbacks', () => {
  it('counts rows per fallback reason and hybrid rows as none', () => {
    expect(
      countFallbacks([
        row('a', 'complaint', true),
        { ...row('b', 'complaint', true), fallbackReason: 'llm-error' },
        { ...row('c', 'not_complaint', false), fallbackReason: 'llm-error' },
      ]),
    ).toEqual({ none: 1, 'llm-error': 2 });
  });
});

describe('runEval rows', () => {
  it('carry the fallback reason of each triage', async () => {
    const { rows } = await runEval([
      {
        id: 'x',
        label: 'complaint',
        harm: false,
        scenario: 's',
        segments: [{ source: 'description', text: 'It leaked.' }],
      },
    ]);
    expect(rows[0]?.fallbackReason).toBe('no-llm');
  });
});
