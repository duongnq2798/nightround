import { describe, expect, it } from 'vitest';
import type { DecisionView } from '../../src/api-types';
import { DECISION_ERRORS } from '../../src/domain/reportability-copy';
import { CONDITIONS, type ReportingClock } from '../../src/domain/reporting';
import {
  clockAppearance,
  clockRule,
  clockStatusText,
  conditionText,
  confirmLines,
  decisionFormIssues,
  decisionLine,
  dueText,
  earlierLine,
  emptyDecisionForm,
  formPreview,
  localToday,
  OUTCOME_OPTIONS,
  REPORTING,
  sectionTone,
  supersededLine,
  toDecisionPayload,
  undecidedLine,
} from '../../static/app/src/shared/reporting-labels';

const clock = (over: Partial<ReportingClock> = {}): ReportingClock => ({
  regime: 'FDA',
  rule: '21 CFR 803.50(a)',
  due: '2026-12-28',
  status: 'due',
  daysLeft: 28,
  condition: null,
  conditional: false,
  ...over,
});

describe('the Reporting clocks copy (spec 2026-12-11)', () => {
  it('states the heading line word for word', () => {
    expect(REPORTING.heading).toBe('Reporting clocks');
    expect(REPORTING.lead).toBe(
      'Deadlines if reportable. A person decides; Nightround computes dates from day 0 and files nothing.',
    );
  });

  it('names each clock by its regime and rule', () => {
    expect(clockRule(clock())).toBe('FDA 21 CFR 803.50(a)');
    expect(clockRule(clock({ regime: 'EU_MDR', rule: 'Art. 87(3)' }))).toBe('EU MDR Art. 87(3)');
  });

  it('says the status at each boundary, in words, with a lozenge that never relies on colour alone', () => {
    expect(clockStatusText(clock({ daysLeft: 2 }))).toBe('Due in 2 days');
    expect(clockStatusText(clock({ daysLeft: 1 }))).toBe('Due in 1 day');
    expect(clockStatusText(clock({ status: 'due-today', daysLeft: 0 }))).toBe('Due today');
    expect(clockStatusText(clock({ status: 'overdue', daysLeft: -1 }))).toBe('Overdue by 1 day');
    expect(clockStatusText(clock({ status: 'overdue', daysLeft: -9 }))).toBe('Overdue by 9 days');
    expect(clockStatusText(clock({ status: 'closed', daysLeft: -9 }))).toBe('Closed');
    expect(clockAppearance(clock())).toBe('inprogress');
    expect(clockAppearance(clock({ status: 'due-today' }))).toBe('moved');
    expect(clockAppearance(clock({ status: 'overdue' }))).toBe('removed');
    expect(clockAppearance(clock({ status: 'closed' }))).toBe('default');
    expect(dueText(clock())).toBe('due 2026-12-28');
  });

  it('never calls a conditional clock overdue, nor colours it as a running deadline (fix round 1, B1)', () => {
    const passed = clock({ status: 'passed', daysLeft: -8, conditional: true });
    expect(clockStatusText(passed)).toBe('Date passed 8 days ago');
    expect(clockStatusText({ ...passed, daysLeft: -1 })).toBe('Date passed 1 day ago');
    for (const status of ['due', 'due-today', 'passed', 'closed'] as const) {
      expect(clockAppearance(clock({ status, conditional: true })), status).toBe('default');
    }
    expect(REPORTING.conditionalNote).toBe(
      'A clock with a condition applies only if its condition does; its date is the earliest it can fall.',
    );
  });

  it('gives a condition as a sentence, with when the clock starts', () => {
    expect(conditionText(CONDITIONS.publicHealth)).toBe(
      'Only for a serious public health threat; this clock starts when you become aware of the threat, which may be later than day 0.',
    );
    expect(conditionText(null)).toBeNull();
  });

  it('shows the section as information while a regime is open, and as success once all are decided (M2)', () => {
    expect(sectionTone({ open: true })).toBe('information');
    expect(sectionTone({ open: false })).toBe('success');
  });

  it('gives the local calendar date for the server (I3)', () => {
    expect(localToday(new Date(2026, 11, 1, 23, 30))).toBe('2026-12-01');
    expect(localToday(new Date(2027, 0, 9, 0, 5))).toBe('2027-01-09');
  });
});

describe('decision lines', () => {
  const decision = (over: Partial<DecisionView> = {}): DecisionView => ({
    regime: 'FDA',
    outcome: 'REPORTED',
    reportedOn: '2026-11-29',
    reference: 'MDR 3001234567-2026-00042',
    rationale: null,
    decidedByName: 'Riley Reviewer',
    decidedAt: '2026-11-30T03:01:00.000Z',
    ...over,
  });

  it('says what was decided, by whom and when', () => {
    expect(decisionLine(decision())).toBe(
      'FDA: reported on 2026-11-29, reference MDR 3001234567-2026-00042. Recorded by Riley Reviewer on 2026-11-30 03:01 UTC.',
    );
    expect(decisionLine(decision({ reference: null }))).toBe(
      'FDA: reported on 2026-11-29. Recorded by Riley Reviewer on 2026-11-30 03:01 UTC.',
    );
    expect(
      decisionLine(
        decision({
          regime: 'EU_MDR',
          outcome: 'NOT_REPORTABLE',
          reportedOn: null,
          reference: null,
          decidedByName: null,
        }),
      ),
    ).toBe('EU MDR: not reportable. Recorded by a reviewer on 2026-11-30 03:01 UTC.');
    expect(decisionLine(decision({ outcome: 'NOT_APPLICABLE', reportedOn: null }))).toBe(
      'FDA: not applicable, the device is not on this market. Recorded by Riley Reviewer on 2026-11-30 03:01 UTC.',
    );
  });

  it('keeps a superseded decision in view, and says what the confirm step will record (I1)', () => {
    expect(supersededLine(decision({ outcome: 'NOT_REPORTABLE', reportedOn: null }))).toBe(
      'Superseded: not reportable, recorded by Riley Reviewer on 2026-11-30 03:01 UTC.',
    );
    expect(supersededLine(decision())).toBe(
      'Superseded: reported on 2026-11-29, recorded by Riley Reviewer on 2026-11-30 03:01 UTC.',
    );
    // Fix round 2, N3: every field the write will keep, each with its label.
    expect(
      confirmLines({
        determinationId: 'rec-1',
        regime: 'FDA',
        outcome: 'REPORTED',
        reportedOn: '2026-12-10',
        reference: 'MDR 1',
      }),
    ).toEqual([
      'Regime: FDA',
      'Decision: Reported',
      'Date the report was sent: 2026-12-10',
      'Reference: MDR 1',
    ]);
    expect(
      confirmLines({
        determinationId: 'rec-1',
        regime: 'EU_MDR',
        outcome: 'NOT_REPORTABLE',
        rationale: 'No serious deterioration in health.',
      }),
    ).toEqual([
      'Regime: EU MDR',
      'Decision: Not reportable',
      'Rationale: No serious deterioration in health.',
    ]);
    expect(
      confirmLines({ determinationId: 'rec-1', regime: 'FDA', outcome: 'NOT_APPLICABLE' }),
    ).toEqual(['Regime: FDA', 'Decision: Not applicable (the device is not on this market)']);
    expect(REPORTING.notRecorded('The determination changed.')).toBe(
      'Not recorded: The determination changed.',
    );
    expect(REPORTING.confirmQuestion).toBe(
      'Record this decision? It is kept permanently; a later decision supersedes it but does not erase it.',
    );
    expect(REPORTING.change).toBe('Change decision');
    expect(REPORTING.changeLabel('EU_MDR')).toBe('Change decision for EU MDR');
  });

  it('says when a regime is undecided, and that a decision on an older determination no longer counts', () => {
    expect(undecidedLine('EU_MDR')).toBe('EU MDR: no reportability decision recorded yet.');
    expect(earlierLine(decision({ outcome: 'NOT_REPORTABLE' }))).toBe(
      'A decision on an earlier determination (not reportable, 2026-11-30) no longer closes these clocks.',
    );
  });
});

describe('the Record reportability form', () => {
  const ctx = {
    determinationId: 'rec-1',
    regime: 'FDA' as const,
    dayZero: '2026-11-20',
    today: '2026-11-30',
  };

  it('offers the three outcomes of the spec', () => {
    expect(OUTCOME_OPTIONS.map((o) => o.value)).toEqual([
      'REPORTED',
      'NOT_REPORTABLE',
      'NOT_APPLICABLE',
    ]);
  });

  it('checks the outcome-specific fields with the server’s words', () => {
    const empty = emptyDecisionForm();
    expect(decisionFormIssues(empty, ctx)).toEqual([
      { field: 'outcome', text: DECISION_ERRORS.outcome },
    ]);
    expect(decisionFormIssues({ ...empty, outcome: 'REPORTED' }, ctx)).toEqual([
      { field: 'reportedOn', text: DECISION_ERRORS.reportedOn },
    ]);
    expect(
      decisionFormIssues({ ...empty, outcome: 'REPORTED', reportedOn: '2026-11-19' }, ctx),
    ).toEqual([{ field: 'reportedOn', text: DECISION_ERRORS.beforeDayZero('2026-11-20') }]);
    expect(
      decisionFormIssues({ ...empty, outcome: 'REPORTED', reportedOn: '2026-12-01' }, ctx),
    ).toEqual([{ field: 'reportedOn', text: DECISION_ERRORS.future }]);
    expect(
      decisionFormIssues(
        { ...empty, outcome: 'REPORTED', reportedOn: '2026-11-30', reference: 'x'.repeat(101) },
        ctx,
      ),
    ).toEqual([{ field: 'reference', text: DECISION_ERRORS.reference }]);
    expect(
      decisionFormIssues({ ...empty, outcome: 'NOT_REPORTABLE', rationale: ' ' }, ctx),
    ).toEqual([{ field: 'rationale', text: DECISION_ERRORS.rationale }]);
    expect(decisionFormIssues({ ...empty, outcome: 'NOT_APPLICABLE' }, ctx)).toEqual([]);
    // M9: a long paste is not cut; the form says so.
    expect(
      decisionFormIssues({ ...empty, outcome: 'NOT_APPLICABLE', rationale: 'x'.repeat(1001) }, ctx),
    ).toEqual([{ field: 'rationale', text: DECISION_ERRORS.rationaleLength }]);
    expect(
      decisionFormIssues({ ...empty, outcome: 'NOT_REPORTABLE', rationale: 'x'.repeat(1001) }, ctx),
    ).toEqual([{ field: 'rationale', text: DECISION_ERRORS.rationaleLength }]);
  });

  it('sends only the fields of the chosen outcome, trimmed', () => {
    const form = {
      outcome: 'REPORTED' as const,
      reportedOn: '2026-11-29',
      reference: ' MDR 1 ',
      rationale: 'not sent',
    };
    expect(toDecisionPayload(form, ctx)).toEqual({
      determinationId: 'rec-1',
      regime: 'FDA',
      outcome: 'REPORTED',
      reportedOn: '2026-11-29',
      reference: 'MDR 1',
    });
    expect(
      toDecisionPayload(
        { ...form, outcome: 'NOT_APPLICABLE', rationale: '  Not sold here. ' },
        ctx,
      ),
    ).toEqual({
      determinationId: 'rec-1',
      regime: 'FDA',
      outcome: 'NOT_APPLICABLE',
      rationale: 'Not sold here.',
    });
    expect(toDecisionPayload(emptyDecisionForm(), ctx)).toBeNull();
  });
});

describe('formPreview: the determination form before it is recorded', () => {
  it('says only that the clocks will run while day 0 is blank or not a date', () => {
    const ae = { death: 'YES' as const, seriousInjury: 'NO' as const, malfunction: 'NO' as const };
    for (const dayZero of ['', '2026-11', '2026-13-45']) {
      expect(formPreview({ dayZero, ae }, ['FDA', 'EU_MDR'], '2026-11-30')).toBe(
        'Reporting clocks will run from day 0.',
      );
    }
  });

  it('names the nearest deadline with no condition if reportable, from the chosen day 0 and facts (B1)', () => {
    expect(
      formPreview(
        { dayZero: '2026-11-28', ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'YES' } },
        ['FDA', 'EU_MDR'],
        '2026-11-30',
      ),
    ).toBe(
      'Reporting clocks will run from day 0. Nearest deadline if reportable: EU MDR Art. 87(3), 2026-12-13 (due in 13 days).',
    );
    expect(
      formPreview(
        { dayZero: '2026-11-28', ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'YES' } },
        ['FDA'],
        '2026-11-30',
      ),
    ).toBe(
      'Reporting clocks will run from day 0. Nearest deadline if reportable: FDA 21 CFR 803.50(a), 2026-12-28 (due in 28 days).',
    );
  });
});
