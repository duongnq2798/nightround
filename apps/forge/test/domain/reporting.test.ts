import type { AeFacts, Tri } from '@nightround/contract';
import { describe, expect, it } from 'vitest';
import {
  CONDITIONS,
  clockStatus,
  currentDecisions,
  decisionsByIssue,
  nearestOpen,
  normalizeRegimes,
  type Regime,
  type ReportabilityDecision,
  reportingClocks,
  reportingOverdue,
  reportingToday,
  reportingView,
} from '../../src/domain/reporting';
import { record } from '../factories';

const BOTH: Regime[] = ['FDA', 'EU_MDR'];
// A Friday before a holiday Monday (Memorial Day 2026).
const DAY_ZERO = '2026-05-22';
const TODAY = '2026-05-22';

const DUE = {
  '21 CFR 803.50(a)': '2026-06-21',
  '21 CFR 803.53': '2026-06-01',
  'Art. 87(3)': '2026-06-06',
  'Art. 87(5)': '2026-06-01',
  'Art. 87(4)': '2026-05-24',
} as const;

const TRI: Tri[] = ['YES', 'NO', 'UNKNOWN'];
const flagged = (fact: Tri) => fact !== 'NO';

/**
 * The spec's table, row by row: which clocks show, with which condition, and which are
 * conditional (fix round 1, B1: those never set the nearest deadline or "overdue").
 */
function expected(ae: AeFacts) {
  const any = flagged(ae.death) || flagged(ae.seriousInjury) || flagged(ae.malfunction);
  if (!any) return [];
  const malfunctionOnly = !flagged(ae.death) && !flagged(ae.seriousInjury);
  type Row = {
    regime: Regime;
    rule: keyof typeof DUE;
    condition: string | null;
    conditional: boolean;
  };
  const rows: Row[] = [
    {
      regime: 'FDA',
      rule: '21 CFR 803.50(a)',
      condition: malfunctionOnly ? CONDITIONS.malfunctionFda : null,
      conditional: false,
    },
    { regime: 'FDA', rule: '21 CFR 803.53', condition: CONDITIONS.remedial, conditional: true },
    {
      regime: 'EU_MDR',
      rule: 'Art. 87(3)',
      condition: malfunctionOnly ? CONDITIONS.malfunctionEu : null,
      conditional: false,
    },
  ];
  if (flagged(ae.death)) {
    rows.push({ regime: 'EU_MDR', rule: 'Art. 87(5)', condition: null, conditional: false });
  } else if (flagged(ae.seriousInjury)) {
    rows.push({
      regime: 'EU_MDR',
      rule: 'Art. 87(5)',
      condition: CONDITIONS.unanticipated,
      conditional: true,
    });
  }
  rows.push({
    regime: 'EU_MDR',
    rule: 'Art. 87(4)',
    condition: CONDITIONS.publicHealth,
    conditional: true,
  });
  return rows.map((row) => ({ ...row, due: DUE[row.rule] }));
}

describe('the condition texts (spec 2026-12-11, fix round 1)', () => {
  it('match the spec, and say when the remedial and threat clocks start', () => {
    expect(CONDITIONS).toEqual({
      remedial:
        'only if remedial action is needed to prevent an unreasonable risk of substantial harm, or FDA asked in writing; this clock starts when you become aware of that need or receive that request, which may be later than day 0',
      unanticipated: 'only if the deterioration in health was unanticipated',
      publicHealth:
        'only for a serious public health threat; this clock starts when you become aware of the threat, which may be later than day 0',
      malfunctionFda:
        'only if a recurrence of the malfunction would be likely to cause or contribute to a death or serious injury',
      malfunctionEu:
        'only if the malfunction led, might have led or might lead to a death or a serious deterioration in health',
    });
  });
});

describe('reportingClocks: the clock matrix', () => {
  const cases = TRI.flatMap((death) =>
    TRI.flatMap((seriousInjury) =>
      TRI.map((malfunction) => ({ death, seriousInjury, malfunction }) as AeFacts),
    ),
  );

  it('covers all 27 combinations of the three adverse event facts', () => {
    expect(cases).toHaveLength(27);
  });

  for (const ae of cases) {
    it(`death ${ae.death}, serious injury ${ae.seriousInjury}, malfunction ${ae.malfunction}`, () => {
      const clocks = reportingClocks({ dayZero: DAY_ZERO, ae }, { regimes: BOTH, today: TODAY });
      expect(
        clocks.map(({ regime, rule, due, condition, conditional }) => ({
          regime,
          rule,
          due,
          condition,
          conditional,
        })),
      ).toEqual(expected(ae));
    });
  }

  it('counts 803.53 in work days and the others in calendar days', () => {
    const ae: AeFacts = { death: 'NO', seriousInjury: 'YES', malfunction: 'NO' };
    const clocks = reportingClocks({ dayZero: '2026-12-24', ae }, { regimes: BOTH, today: TODAY });
    expect(Object.fromEntries(clocks.map((c) => [c.rule, c.due]))).toEqual({
      '21 CFR 803.50(a)': '2027-01-23',
      '21 CFR 803.53': '2027-01-04',
      'Art. 87(3)': '2027-01-08',
      'Art. 87(5)': '2027-01-03',
      'Art. 87(4)': '2026-12-26',
    });
  });
});

describe('the Reporting regimes setting filters the clocks', () => {
  const ae: AeFacts = { death: 'YES', seriousInjury: 'NO', malfunction: 'NO' };
  it('shows only FDA clocks for FDA, only EU MDR clocks for EU MDR', () => {
    const fda = reportingClocks({ dayZero: DAY_ZERO, ae }, { regimes: ['FDA'], today: TODAY });
    expect(fda.map((c) => c.rule)).toEqual(['21 CFR 803.50(a)', '21 CFR 803.53']);
    const eu = reportingClocks({ dayZero: DAY_ZERO, ae }, { regimes: ['EU_MDR'], today: TODAY });
    expect(eu.map((c) => c.rule)).toEqual(['Art. 87(3)', 'Art. 87(5)', 'Art. 87(4)']);
  });

  it('keeps the FDA, EU MDR order whatever order the setting lists', () => {
    expect(normalizeRegimes(['EU_MDR', 'FDA', 'EU_MDR'])).toEqual(['FDA', 'EU_MDR']);
    expect(normalizeRegimes([])).toEqual([]);
  });
});

describe('clockStatus at the boundaries', () => {
  it('is due in N days before the date, due today on it, overdue after it', () => {
    expect(clockStatus('2026-06-01', '2026-05-30', false)).toEqual({ status: 'due', daysLeft: 2 });
    expect(clockStatus('2026-06-01', '2026-05-31', false)).toEqual({ status: 'due', daysLeft: 1 });
    expect(clockStatus('2026-06-01', '2026-06-01', false)).toEqual({
      status: 'due-today',
      daysLeft: 0,
    });
    expect(clockStatus('2026-06-01', '2026-06-02', false)).toEqual({
      status: 'overdue',
      daysLeft: -1,
    });
  });

  it('says a conditional clock has passed, never that it is overdue', () => {
    expect(clockStatus('2026-06-01', '2026-06-02', false, true)).toEqual({
      status: 'passed',
      daysLeft: -1,
    });
    expect(clockStatus('2026-06-01', '2026-06-01', false, true).status).toBe('due-today');
    expect(clockStatus('2026-06-01', '2026-06-02', true, true).status).toBe('closed');
  });

  it('is closed whatever the date once the regime is decided', () => {
    expect(clockStatus('2026-06-01', '2026-06-20', true)).toEqual({
      status: 'closed',
      daysLeft: -19,
    });
    expect(clockStatus('2026-06-01', '2026-06-01', true).status).toBe('closed');
  });

  it('closes every clock of a decided regime and none of the other', () => {
    const ae: AeFacts = { death: 'NO', seriousInjury: 'NO', malfunction: 'YES' };
    const clocks = reportingClocks(
      { dayZero: DAY_ZERO, ae },
      { regimes: BOTH, closed: ['EU_MDR'], today: '2026-05-25' },
    );
    expect(clocks.map((c) => [c.rule, c.status])).toEqual([
      ['21 CFR 803.50(a)', 'due'],
      ['21 CFR 803.53', 'due'],
      ['Art. 87(3)', 'closed'],
      ['Art. 87(4)', 'closed'],
    ]);
    const later = reportingClocks(
      { dayZero: DAY_ZERO, ae },
      { regimes: BOTH, today: '2026-06-03' },
    );
    expect(later.map((c) => [c.rule, c.status])).toEqual([
      ['21 CFR 803.50(a)', 'due'],
      ['21 CFR 803.53', 'passed'],
      ['Art. 87(3)', 'due'],
      ['Art. 87(4)', 'passed'],
    ]);
  });
});

describe('nearestOpen and reportingOverdue', () => {
  const ae: AeFacts = { death: 'NO', seriousInjury: 'NO', malfunction: 'YES' };

  it('picks the open unconditional clock with the earliest due date', () => {
    const clocks = reportingClocks({ dayZero: DAY_ZERO, ae }, { regimes: BOTH, today: TODAY });
    expect(nearestOpen(clocks)?.rule).toBe('Art. 87(3)');
    const fdaOnly = reportingClocks(
      { dayZero: DAY_ZERO, ae },
      { regimes: BOTH, closed: ['EU_MDR'], today: TODAY },
    );
    expect(nearestOpen(fdaOnly)?.rule).toBe('21 CFR 803.50(a)');
    const death = reportingClocks(
      { dayZero: DAY_ZERO, ae: { death: 'UNKNOWN', seriousInjury: 'NO', malfunction: 'NO' } },
      { regimes: BOTH, today: TODAY },
    );
    expect(nearestOpen(death)?.rule).toBe('Art. 87(5)');
    const injury = reportingClocks(
      { dayZero: DAY_ZERO, ae: { death: 'NO', seriousInjury: 'YES', malfunction: 'NO' } },
      { regimes: BOTH, today: TODAY },
    );
    expect(nearestOpen(injury)?.rule).toBe('Art. 87(3)');
  });

  it('malfunction YES, EU MDR only, day 0 + 3: not overdue, and the nearest is Art. 87(3)', () => {
    const clocks = reportingClocks(
      { dayZero: DAY_ZERO, ae },
      { regimes: ['EU_MDR'], today: '2026-05-25' },
    );
    expect(clocks.find((c) => c.rule === 'Art. 87(4)')?.status).toBe('passed');
    expect(reportingOverdue(clocks)).toBe(false);
    expect(nearestOpen(clocks)).toMatchObject({ rule: 'Art. 87(3)', due: '2026-06-06' });
  });

  it('gives null when every clock is closed, and overdue only for an open unconditional clock past its date', () => {
    const closed = reportingClocks(
      { dayZero: DAY_ZERO, ae },
      { regimes: BOTH, closed: BOTH, today: '2026-12-01' },
    );
    expect(nearestOpen(closed)).toBeNull();
    expect(reportingOverdue(closed)).toBe(false);
    const late = reportingClocks({ dayZero: DAY_ZERO, ae }, { regimes: BOTH, today: '2026-06-07' });
    expect(reportingOverdue(late)).toBe(true);
    const onTime = reportingClocks(
      { dayZero: DAY_ZERO, ae },
      { regimes: BOTH, today: '2026-06-06' },
    );
    expect(reportingOverdue(onTime)).toBe(false);
  });
});

describe('reportingToday (fix round 1, I3)', () => {
  it("takes the caller's local date within one day of the UTC date", () => {
    expect(reportingToday('2026-12-11', '2026-12-12')).toBe('2026-12-12');
    expect(reportingToday('2026-12-11', '2026-12-10')).toBe('2026-12-10');
    expect(reportingToday('2026-12-11', '2026-12-11')).toBe('2026-12-11');
  });

  it('keeps the UTC date for anything else', () => {
    for (const local of [
      '2026-12-13',
      '2026-12-09',
      '2026-02-30',
      '2026-13-45',
      '12/11/2026',
      '',
      42,
      null,
      undefined,
    ]) {
      expect(reportingToday('2026-12-11', local), String(local)).toBe('2026-12-11');
    }
  });
});

function decision(overrides: Partial<ReportabilityDecision> = {}): ReportabilityDecision {
  return {
    id: 'rd-1',
    issueKey: 'NRT-1',
    determinationId: 'rec-1',
    regime: 'FDA',
    outcome: 'NOT_REPORTABLE',
    reportedOn: null,
    reference: null,
    rationale: 'No death or serious injury; the malfunction would not be likely to cause one.',
    decidedBy: 'acc-reviewer',
    decidedAt: '2026-11-30T05:00:00.000Z',
    ...overrides,
  };
}

describe('currentDecisions', () => {
  it('takes the newest decision per regime of the current determination', () => {
    const rows = [
      decision({ id: 'rd-1', decidedAt: '2026-11-30T05:00:00.000Z' }),
      decision({
        id: 'rd-2',
        decidedAt: '2026-11-30T06:00:00.000Z',
        outcome: 'REPORTED',
        reportedOn: '2026-11-30',
        rationale: null,
      }),
      decision({ id: 'rd-3', regime: 'EU_MDR', outcome: 'NOT_APPLICABLE', rationale: null }),
      decision({ id: 'rd-4', determinationId: 'rec-0', regime: 'EU_MDR' }),
    ];
    const current = currentDecisions(rows, 'rec-1');
    expect(current.FDA?.id).toBe('rd-2');
    expect(current.EU_MDR?.id).toBe('rd-3');
  });

  it('breaks a tie on the time by the id, as the determination reads do', () => {
    const rows = [decision({ id: 'rd-b' }), decision({ id: 'rd-a' })];
    expect(currentDecisions(rows, 'rec-1').FDA?.id).toBe('rd-b');
  });

  it('ignores decisions tied to an older determination', () => {
    expect(currentDecisions([decision({ determinationId: 'rec-0' })], 'rec-1')).toEqual({});
  });
});

describe('decisionsByIssue', () => {
  it('groups the decisions by request, keeping their order', () => {
    const rows = [
      decision({ id: 'a', issueKey: 'NRT-1' }),
      decision({ id: 'b', issueKey: 'NRT-2' }),
      decision({ id: 'c', issueKey: 'NRT-1' }),
    ];
    const grouped = decisionsByIssue(rows);
    expect([...grouped.keys()]).toEqual(['NRT-1', 'NRT-2']);
    expect(grouped.get('NRT-1')?.map((d) => d.id)).toEqual(['a', 'c']);
  });
});

describe('reportingView', () => {
  const complaint = record({ id: 'rec-1', dayZero: DAY_ZERO });

  it('shows no clocks for no determination, a non-complaint or a complaint with no flag', () => {
    const none = { applies: false, clocks: [], regimes: [], open: false };
    expect(reportingView(null, [], BOTH, TODAY)).toEqual(none);
    const notComplaint = record({ outcome: 'NOT_COMPLAINT', reportabilityFlag: false });
    expect(reportingView(notComplaint, [], BOTH, TODAY)).toEqual(none);
    const noFlag = record({
      reportabilityFlag: false,
      ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'NO' },
    });
    expect(reportingView(noFlag, [], BOTH, TODAY)).toEqual(none);
  });

  it('lists each regime of the setting with its current decision, open until all are decided', () => {
    const fda = decision();
    const view = reportingView(complaint, [fda], BOTH, TODAY);
    expect(view.applies).toBe(true);
    expect(view.open).toBe(true);
    expect(view.regimes).toEqual([
      { regime: 'FDA', decision: fda, superseded: [], earlier: null },
      { regime: 'EU_MDR', decision: null, superseded: [], earlier: null },
    ]);
    expect(view.clocks.filter((c) => c.status === 'closed').map((c) => c.regime)).toEqual([
      'FDA',
      'FDA',
    ]);
    const eu = decision({ id: 'rd-2', regime: 'EU_MDR', outcome: 'NOT_APPLICABLE' });
    const both = reportingView(complaint, [fda, eu], BOTH, TODAY);
    expect(both.open).toBe(false);
    expect(both.clocks.every((c) => c.status === 'closed')).toBe(true);
  });

  it('closes the clocks when every regime of the setting is decided, ignoring the others', () => {
    const view = reportingView(complaint, [decision()], ['FDA'], TODAY);
    expect(view.open).toBe(false);
    expect(view.regimes.map((r) => r.regime)).toEqual(['FDA']);
  });

  it('reopens the clocks for a newer determination, keeping the older decision as earlier', () => {
    const older = decision({ determinationId: 'rec-0' });
    const view = reportingView(complaint, [older], BOTH, TODAY);
    expect(view.open).toBe(true);
    expect(view.regimes[0]).toEqual({
      regime: 'FDA',
      decision: null,
      superseded: [],
      earlier: older,
    });
    expect(view.clocks.some((c) => c.status === 'closed')).toBe(false);
  });

  it('lets a later decision on the same determination supersede the earlier ones (fix round 1, I1)', () => {
    const first = decision({ id: 'rd-1', decidedAt: '2026-05-23T10:00:00.000Z' });
    const second = decision({
      id: 'rd-2',
      outcome: 'NOT_APPLICABLE',
      rationale: null,
      decidedAt: '2026-05-24T10:00:00.000Z',
    });
    const third = decision({
      id: 'rd-3',
      outcome: 'REPORTED',
      reportedOn: '2026-05-25',
      rationale: null,
      decidedAt: '2026-05-25T10:00:00.000Z',
    });
    const other = decision({ id: 'rd-4', determinationId: 'rec-0' });
    const view = reportingView(complaint, [second, other, third, first], BOTH, TODAY);
    expect(view.regimes[0]).toEqual({
      regime: 'FDA',
      decision: third,
      superseded: [second, first],
      earlier: null,
    });
  });
});
