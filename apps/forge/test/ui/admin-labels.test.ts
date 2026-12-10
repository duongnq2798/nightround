import { describe, expect, it } from 'vitest';
import type { BlockCheck, EvalReport, WorkflowGate } from '../../src/api-types';
import { EVAL_SETS } from '../../src/domain/jobs';
import { SCAN_WINDOWS } from '../../src/domain/settings';
import {
  attemptLine,
  blockCheckSummary,
  canCheck,
  changeSummary,
  cssVar,
  deletionNote,
  EVAL_SET_NAMES,
  falseAlarmLines,
  gateAppearance,
  gateReadText,
  llmLine,
  lotThresholdProblem,
  meterTokens,
  missedIds,
  parseProjectKeys,
  percent,
  REGIME_OPTIONS,
  REGIMES_LEGEND,
  regimeOption,
  reportLines,
  SCAN_WINDOW_OPTIONS,
  SETTINGS_COPY,
  searchProblem,
  searchResultText,
  usageLevel,
  workflowNote,
} from '../../static/app/src/admin/admin-labels';

const blocked = {
  from: 'Waiting for support',
  transition: 'Resolve',
  to: 'Resolved',
  httpStatus: 400,
  blockedByGate: true,
  message: 'A complaint determination … (ISO 13485 §8.2.2).',
};

function check(overrides: Partial<BlockCheck> = {}): BlockCheck {
  return {
    projectKey: 'NRT',
    workflowId: 'wf-1',
    workflowName: 'NRT service workflow',
    issueTypeId: '10001',
    issueKey: 'NRT-900',
    attempts: [blocked, { ...blocked, transition: 'Cancel request', to: 'Canceled' }],
    leaked: false,
    passedWithDetermination: true,
    deleted: true,
    error: null,
    ...overrides,
  };
}

const workflow = (state: WorkflowGate['state']): WorkflowGate => ({
  id: 'wf-1',
  name: 'NRT service workflow',
  state,
  doneTransitions: 2,
  gatedTransitions: 2,
  issueTypeIds: ['10001'],
});

describe('settings helpers', () => {
  it('reads project keys from free text', () => {
    expect(parseProjectKeys(' nrt, CORV  nrt\nabc ')).toEqual(['NRT', 'CORV', 'ABC']);
    expect(parseProjectKeys('  ')).toEqual([]);
  });
  it('describes the LLM state', () => {
    expect(llmLine({ enabled: true, usedToday: 4, cap: 300, model: 'claude-haiku-5-5' })).toBe(
      'LLM on · claude-haiku-5-5 · 4 of 300 calls used today (UTC)',
    );
    expect(llmLine({ enabled: false, usedToday: 0, cap: 300, model: null })).toMatch(
      /^LLM switched off \(NIGHTROUND_LLM_ENABLED\)/,
    );
  });
  it('grades usage against the cap, in words as well as in the bar', () => {
    expect(usageLevel(10, 300)).toEqual({ level: 'ok', ratio: 10 / 300, note: null });
    expect(usageLevel(250, 300)).toEqual({
      level: 'near',
      ratio: 250 / 300,
      note: '50 LLM calls left today.',
    });
    const reached = {
      level: 'reached',
      ratio: 1,
      note: 'Daily LLM limit reached: triage runs on rules only until it resets at 00:00 UTC.',
    };
    expect(usageLevel(300, 300)).toEqual(reached);
    expect(usageLevel(310, 300)).toEqual(reached);
    expect(usageLevel(0, 0)).toEqual(reached);
  });
  it('says what a reviewer search found, including nothing (WCAG 4.1.3)', () => {
    expect(searchResultText(0)).toBe('Nobody found. Try another name.');
    expect(searchResultText(1)).toBe('1 person found.');
    expect(searchResultText(3)).toBe('3 people found.');
  });
  it('fills the meter by severity on a lighter track of the same hue (dataviz meter)', () => {
    expect(meterTokens('ok')).toEqual({
      track: 'color.background.brand.subtlest',
      fill: 'color.background.brand.bold',
    });
    // The chart token, not warning bold: see test/ui/meter-contrast.test.ts.
    expect(meterTokens('near')).toEqual({
      track: 'color.background.warning',
      fill: 'color.chart.warning.bold',
    });
    expect(meterTokens('reached')).toEqual({
      track: 'color.background.danger',
      fill: 'color.background.danger.bold',
    });
  });
});

describe('gate helpers', () => {
  it('checks only a workflow that carries the gate', () => {
    expect(canCheck(workflow('gated'))).toBe(true);
    expect(canCheck(workflow('partly-gated'))).toBe(true);
    expect(canCheck(workflow('not-gated'))).toBe(false);
    expect(canCheck(workflow('shared'))).toBe(false);
    expect(gateAppearance('gated')).toBe('success');
    expect(gateAppearance('not-editable')).toBe('removed');
  });
  it('says what a gate read found, in words (WCAG 4.1.3)', () => {
    const status = {
      projectKey: 'NRT',
      state: 'gated' as const,
      workflows: [workflow('gated'), workflow('shared')],
      issueTypes: [],
      checkedAt: '2026-11-30T03:00:00.000Z',
    };
    expect(gateReadText(status)).toBe('Gate status for NRT: Gated, 2 workflows.');
    expect(gateReadText({ ...status, workflows: [workflow('gated')] })).toBe(
      'Gate status for NRT: Gated, 1 workflow.',
    );
    expect(gateReadText({ ...status, state: 'not-gated', workflows: [] })).toBe(
      'Gate status for NRT: Not gated, no workflows.',
    );
  });
  it('summarizes an attach', () => {
    const status = {
      projectKey: 'NRT',
      state: 'gated' as const,
      workflows: [],
      issueTypes: [],
      checkedAt: '2026-11-30T03:00:00.000Z',
    };
    expect(
      changeSummary({
        projectKey: 'NRT',
        changed: ['A'],
        skipped: [{ name: 'jira', state: 'not-editable' }],
        errors: [],
        status,
      }),
    ).toBe('Changed: A. Left alone: jira (managed by Jira).');
    expect(
      changeSummary({
        projectKey: 'NRT',
        changed: [],
        skipped: [
          { name: 'B', state: 'shared' },
          { name: 'C', state: 'not-gated' },
        ],
        errors: [],
        status,
      }),
    ).toBe('Left alone: B (shared with other projects), C (not gated).');
    expect(changeSummary({ projectKey: 'NRT', changed: [], skipped: [], errors: [], status })).toBe(
      'Nothing to change.',
    );
  });
  it('says what happens on a workflow the gate does not cover', () => {
    for (const state of ['not-gated', 'not-editable', 'shared'] as const) {
      expect(workflowNote(workflow(state))).toBe(
        'Resolve is not blocked here: the safety net reopens a request resolved without a determination.',
      );
    }
    expect(workflowNote(workflow('gated'))).toBeNull();
    expect(workflowNote(workflow('partly-gated'))).toBeNull();
  });
  it('asks for two letters before a reviewer search', () => {
    expect(searchProblem(' r ')).toBe('Type at least 2 letters of a name.');
    expect(searchProblem('')).toBe('Type at least 2 letters of a name.');
    expect(searchProblem('ri')).toBeNull();
  });
  it('turns a meter token into its ADS variable', () => {
    expect(cssVar('color.chart.warning.bold')).toBe('var(--ds-chart-warning-bold)');
    expect(cssVar('color.background.brand.subtlest')).toBe('var(--ds-background-brand-subtlest)');
  });
  it('passes a check only when every Done transition was blocked and a determination let it through', () => {
    expect(blockCheckSummary(check()).ok).toBe(true);
    expect(blockCheckSummary(check({ passedWithDetermination: false })).ok).toBe(false);
    expect(blockCheckSummary(check({ leaked: true })).text).toMatch(/does not hold/);
    expect(blockCheckSummary(check({ attempts: [] })).text).toMatch(/No Done transition/);
    expect(blockCheckSummary(check({ error: 'HTTP 500' })).text).toBe(
      'The check stopped: HTTP 500',
    );
  });
  it('reports each attempt and whether the test request is gone', () => {
    expect(attemptLine(blocked)).toBe(
      'Waiting for support → Resolved via "Resolve": HTTP 400, blocked by the gate',
    );
    expect(deletionNote(check())).toBe('The test request NRT-900 was deleted.');
    expect(deletionNote(check({ deleted: false }))).toBe(
      'Delete the test request NRT-900 by hand: Nightround could not.',
    );
    expect(deletionNote(check({ issueKey: null, deleted: false }))).toBe(
      'No test request was created.',
    );
  });
});

describe('measurement helpers', () => {
  const metrics = {
    total: 4,
    complaints: 2,
    nonComplaints: 2,
    tp: 2,
    fn: 0,
    fp: 1,
    tn: 1,
    recall: 1,
    falseAlarmRate: 0.5,
    precision: 2 / 3,
    harmRecall: null,
  };
  const report = (set: EvalReport['set'], withRows: boolean): EvalReport => ({
    runId: 'run-1',
    set,
    model: 'claude-haiku-5-5',
    startedAt: '2026-11-30T03:00:00.000Z',
    finishedAt: '2026-11-30T03:02:00.000Z',
    metrics,
    fallbacks: { 'llm-error': 1 },
    llmCalls: 4,
    inputTokens: 4000,
    outputTokens: 1200,
    p95CallMs: 5200,
    ...(withRows
      ? {
          rows: [
            {
              id: 'D01',
              label: 'complaint',
              harm: true,
              scenario: 's',
              verdict: 'likely',
              flagged: true,
              mode: 'hybrid',
              fallbackReason: null,
            },
            {
              id: 'D02',
              label: 'not_complaint',
              harm: false,
              scenario: 's',
              verdict: 'possible',
              flagged: true,
              mode: 'hybrid',
              fallbackReason: null,
            },
          ],
        }
      : {}),
  });

  it('offers the three eval sets', () => {
    expect(EVAL_SET_NAMES).toEqual([...EVAL_SETS]);
  });
  it('formats rates', () => {
    expect(percent(2 / 3)).toBe('66.7%');
    expect(percent(null)).toBe('n/a');
  });
  it('lists misses and false alarms for a dev set', () => {
    expect(missedIds(report('dev', true).rows)).toEqual({ missed: [], falseAlarms: ['D02'] });
    expect(reportLines(report('dev', true)).body.at(-1)).toBe('Missed: none. False alarms: D02.');
  });
  it('lists the detail of each false alarm', () => {
    const rows = [
      {
        id: 'D02',
        label: 'not_complaint' as const,
        harm: false,
        scenario: 's',
        verdict: 'possible' as const,
        flagged: true,
        mode: 'hybrid' as const,
        fallbackReason: null,
        detail: {
          rulesVerdict: 'unlikely' as const,
          rulesHarm: false,
          llmVerdict: 'possible' as const,
          rationale: 'Mentions a fall.',
          quote: 'he fell',
        },
      },
    ];
    expect(falseAlarmLines(rows)).toEqual([
      'D02: rules unlikely; merged possible; rationale: Mentions a fall.; quote: "he fell"',
    ]);
    expect(falseAlarmLines(undefined)).toEqual([]);
    expect(falseAlarmLines(report('dev', true).rows)).toEqual([]);
  });
  it('shows totals only for the blind set', () => {
    const lines = reportLines(report('blind', false));
    expect(lines.title).toBe('blind · claude-haiku-5-5 · 2026-11-30 03:00 UTC');
    expect(lines.body.join(' ')).not.toMatch(/Missed|False alarms:/);
    expect(lines.body[0]).toBe(
      '4 tickets (2 complaints): recall 100%, harm recall n/a, precision 66.7%, false alarm rate 50%.',
    );
    expect(lines.body[1]).toBe(
      'LLM: 4 calls, 4000 input and 1200 output tokens, p95 5.2 s per call.',
    );
    expect(lines.body[2]).toBe('Fallbacks: llm-error 1.');
  });
});

// Plan 4 R12: the Night round window and the lot threshold on the Settings card.
describe('Night round settings', () => {
  it('offers the scan windows the service accepts', () => {
    expect([...SCAN_WINDOW_OPTIONS]).toEqual([...SCAN_WINDOWS]);
    expect(SETTINGS_COPY.windowLegend).toBe(
      'Night round window (the default on the Night round page)',
    );
    expect(SETTINGS_COPY.windowOption(90)).toBe('90 days');
    expect(SETTINGS_COPY.thresholdLabel).toBe(
      'Consider CAPA at (complaints on one lot in 30 days)',
    );
  });
  it('offers FDA, EU MDR or both as the reporting regimes (spec 2026-12-11)', () => {
    expect(REGIME_OPTIONS.map((o) => [o.label, [...o.regimes]])).toEqual([
      ['FDA and EU MDR', ['FDA', 'EU_MDR']],
      ['FDA only', ['FDA']],
      ['EU MDR only', ['EU_MDR']],
    ]);
    expect(REGIMES_LEGEND).toMatch(/^Reporting regimes/);
    expect(regimeOption(['EU_MDR', 'FDA'])).toBe('both');
    expect(regimeOption(['FDA'])).toBe('fda');
    expect(regimeOption(['EU_MDR'])).toBe('eu');
    expect(regimeOption([])).toBe('both');
  });
  it('accepts a whole number from 1 to 50, in the words the service uses', () => {
    for (const ok of ['1', '3', ' 50 ']) expect(lotThresholdProblem(ok), ok).toBeNull();
    for (const bad of ['', '0', '51', '2.5', 'three', '-1']) {
      expect(lotThresholdProblem(bad), bad).toBe(
        'The lot threshold is a whole number from 1 to 50.',
      );
    }
  });
});
