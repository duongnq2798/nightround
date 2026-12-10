import { describe, expect, it } from 'vitest';
import { DECISION_SUPPORT } from '../../../src/domain/copy';
import { CONDITIONS, type ReportabilityDecision } from '../../../src/domain/reporting';
import {
  determinationStatus,
  REPORTABILITY_NOTE,
  reportabilityPending,
  TRUNCATED_NOTE,
} from '../../../src/services/actions/determinations';
import { CLOCKS_NOTE } from '../../../src/services/actions/reporting';
import { actionDeps } from '../../action-helpers';
import { record } from '../../factories';

describe('determinationStatus (R7)', () => {
  it('returns the newest record, with the decider’s name read as the caller', async () => {
    const f = actionDeps();
    await f.determinations.insert(
      record({
        id: 'rec-1',
        issueKey: 'CORV-2',
        outcome: 'NOT_COMPLAINT',
        path: 'fast',
        rationale: 'A how-to question.',
        reportabilityFlag: false,
        decidedAt: '2026-11-20T09:00:00.000Z',
      }),
      'h1',
    );
    await f.determinations.insert(
      record({
        id: 'rec-2',
        issueKey: 'CORV-2',
        dayZero: '2026-11-20',
        decidedAt: '2026-11-25T09:00:00.000Z',
        supersedesId: 'rec-1',
      }),
      'h2',
    );
    expect(await determinationStatus({ issueKey: 'corv-2' }, f.deps)).toEqual({
      issueKey: 'CORV-2',
      outcome: 'COMPLAINT',
      path: 'reviewer',
      decidedBy: 'Rae Reviewer',
      decidedAt: '2026-11-25T09:00:00.000Z',
      dayZero: '2026-11-20',
      daysSinceDayZero: 10,
      reportabilityNeeded: true,
      clocks: [
        {
          regime: 'FDA',
          rule: '21 CFR 803.50(a)',
          due: '2026-12-20',
          status: 'due',
          daysLeft: 20,
          condition: CONDITIONS.malfunctionFda,
          conditional: false,
        },
        {
          regime: 'FDA',
          rule: '21 CFR 803.53',
          due: '2026-11-30',
          status: 'due-today',
          daysLeft: 0,
          condition: CONDITIONS.remedial,
          conditional: true,
        },
        {
          regime: 'EU_MDR',
          rule: 'Art. 87(3)',
          due: '2026-12-05',
          status: 'due',
          daysLeft: 5,
          condition: CONDITIONS.malfunctionEu,
          conditional: false,
        },
        {
          regime: 'EU_MDR',
          rule: 'Art. 87(4)',
          due: '2026-11-22',
          status: 'passed',
          daysLeft: -8,
          condition: CONDITIONS.publicHealth,
          conditional: true,
        },
      ],
      reportability: [
        {
          regime: 'FDA',
          outcome: 'NONE',
          reportedOn: null,
          reference: null,
          rationale: null,
          decidedBy: null,
          decidedAt: null,
        },
        {
          regime: 'EU_MDR',
          outcome: 'NONE',
          reportedOn: null,
          reference: null,
          rationale: null,
          decidedBy: null,
          decidedAt: null,
        },
      ],
      note: `${CLOCKS_NOTE} ${DECISION_SUPPORT}`,
    });
    expect(CLOCKS_NOTE).toContain('if the event is reportable');
    expect(CLOCKS_NOTE).toContain('draws no conclusion about reporting obligations');
    expect(f.issues.nameReads).toEqual([{ accountId: 'acc-reviewer', as: 'user' }]);
  });

  it('answers NONE for a request with no record', async () => {
    const f = actionDeps();
    expect(await determinationStatus({ issueKey: 'CORV-3' }, f.deps)).toMatchObject({
      outcome: 'NONE',
      path: null,
      decidedBy: null,
      daysSinceDayZero: null,
      reportabilityNeeded: false,
      clocks: [],
      reportability: [],
      note: DECISION_SUPPORT,
    });
  });

  it('gives the current decision per regime of the setting, closing its clocks', async () => {
    const f = actionDeps();
    f.settings.value.reportingRegimes = ['FDA'];
    await f.determinations.insert(
      record({ id: 'rec-1', issueKey: 'CORV-2', dayZero: '2026-11-20' }),
      'h1',
    );
    await f.reportability.insert({
      id: 'rd-1',
      issueKey: 'CORV-2',
      determinationId: 'rec-1',
      regime: 'FDA',
      outcome: 'REPORTED',
      reportedOn: '2026-11-27',
      reference: 'MDR 3001234567-2026-00042',
      rationale: null,
      decidedBy: 'acc-reviewer',
      decidedAt: '2026-11-27T10:00:00.000Z',
    });
    const answer = await determinationStatus({ issueKey: 'CORV-2' }, f.deps);
    expect(answer.clocks.map((c) => [c.rule, c.status])).toEqual([
      ['21 CFR 803.50(a)', 'closed'],
      ['21 CFR 803.53', 'closed'],
    ]);
    expect(answer.reportability).toEqual([
      {
        regime: 'FDA',
        outcome: 'REPORTED',
        reportedOn: '2026-11-27',
        reference: 'MDR 3001234567-2026-00042',
        rationale: null,
        decidedBy: 'Rae Reviewer',
        decidedAt: '2026-11-27T10:00:00.000Z',
      },
    ]);
  });

  it('answers a hidden request exactly as a missing one (Review Focus 1)', async () => {
    const f = actionDeps();
    await f.determinations.insert(record({ issueKey: 'CORV-3' }), 'h1');
    f.search.hidden.add('CORV-3');
    await expect(determinationStatus({ issueKey: 'CORV-3' }, f.deps)).rejects.toThrow(
      'You cannot view CORV-3, or it does not exist.',
    );
    await expect(determinationStatus({ issueKey: 'CORV-999' }, f.deps)).rejects.toThrow(
      'You cannot view CORV-999, or it does not exist.',
    );
  });
});

describe('reportabilityPending (R7)', () => {
  async function seeded() {
    const f = actionDeps();
    const add = (id: string, issueKey: string, over: Parameters<typeof record>[0] = {}) =>
      f.determinations.insert(record({ id, issueKey, ...over }), id);
    await add('r1', 'CORV-1', { dayZero: '2026-11-01' });
    await add('r2', 'CORV-2', { dayZero: '2026-11-02', reportabilityFlag: false });
    await add('r3', 'CORV-3', {
      dayZero: '2026-11-03',
      outcome: 'NOT_COMPLAINT',
      reportabilityFlag: false,
      rationale: 'No allegation.',
    });
    await add('r4', 'CORV-4', { dayZero: '2026-08-01' });
    await add('r5', 'CORV-5', { dayZero: '2026-11-20' });
    // CORV-6 was first recorded as no complaint, then revised: the newest record decides.
    await add('r6', 'CORV-6', {
      dayZero: '2026-10-15',
      outcome: 'NOT_COMPLAINT',
      reportabilityFlag: false,
      rationale: 'First read as a question.',
      decidedAt: '2026-11-01T09:00:00.000Z',
    });
    await add('r7', 'CORV-6', { dayZero: '2026-10-15', supersedesId: 'r6' });
    await add('r8', 'NRT-1', { dayZero: '2026-11-10' });
    f.search.hidden.add('CORV-5');
    return f;
  }

  it('lists every flagged complaint the caller can view, whatever its age, nearest deadline first (fix round 1, I4)', async () => {
    const f = await seeded();
    const answer = await reportabilityPending({ days: '30' }, f.deps);
    expect(answer).toMatchObject({ projectKey: 'CORV', more: 0, truncated: false });
    expect(answer).not.toHaveProperty('days');
    expect(answer.items.map((i) => [i.issueKey, i.dayZero, i.daysSinceDayZero])).toEqual([
      ['CORV-4', '2026-08-01', 121],
      ['CORV-6', '2026-10-15', 46],
      ['CORV-1', '2026-11-01', 29],
    ]);
    expect(answer.items[1]).toMatchObject({ summary: 'Request 6', ae: { malfunction: 'YES' } });
    expect(answer.note).toBe(`${REPORTABILITY_NOTE} ${CLOCKS_NOTE} ${DECISION_SUPPORT}`);
    expect(REPORTABILITY_NOTE).toBe(
      'Each of these complaints has an adverse-event fact of YES or UNKNOWN, so a person must assess whether it is reportable. Nightround lists them only and draws no conclusion about reporting obligations.',
    );
  });

  it('reads the project the caller names, and refuses an unprotected project', async () => {
    const f = await seeded();
    const named = await reportabilityPending({ projectKey: 'corv' }, f.deps);
    expect(named.items.map((i) => i.issueKey)).toEqual(['CORV-4', 'CORV-6', 'CORV-1']);
    await expect(reportabilityPending({ projectKey: 'NRT' }, f.deps)).rejects.toThrow(
      'Nightround is not active for project NRT.',
    );
  });

  it('says when the project had more flagged complaints than one read takes (I2)', async () => {
    const f = await seeded();
    f.determinations.flaggedTruncated = true;
    const answer = await reportabilityPending({}, f.deps);
    expect(answer.truncated).toBe(true);
    expect(answer.note).toBe(
      `${REPORTABILITY_NOTE} ${CLOCKS_NOTE} ${TRUNCATED_NOTE} ${DECISION_SUPPORT}`,
    );
  });

  it('reads decisions for exactly the flagged complaints, not the newest of the project (I2)', async () => {
    const f = await seeded();
    await reportabilityPending({}, f.deps);
    expect(f.reportability.asked).toEqual([['CORV-4', 'CORV-6', 'CORV-1', 'CORV-5']]);
    expect(f.determinations.flaggedRegimes).toEqual([['FDA', 'EU_MDR']]);
  });
});

describe('reportabilityPending with clocks (spec 2026-12-11)', () => {
  const decision = (over: Partial<ReportabilityDecision>): ReportabilityDecision => ({
    id: 'rd-1',
    issueKey: 'CORV-1',
    determinationId: 'r1',
    regime: 'EU_MDR',
    outcome: 'NOT_APPLICABLE',
    reportedOn: null,
    reference: null,
    rationale: 'Not sold in the EU.',
    decidedBy: 'acc-reviewer',
    decidedAt: '2026-11-29T10:00:00.000Z',
    ...over,
  });

  it('leaves out complaints whose clocks are all closed and sorts by the nearest due date', async () => {
    const f = actionDeps();
    const add = (id: string, issueKey: string, dayZero: string) =>
      f.determinations.insert(record({ id, issueKey, dayZero }), id);
    await add('r1', 'CORV-1', '2026-11-01');
    await add('r2', 'CORV-2', '2026-10-30');
    await add('r4', 'CORV-4', '2026-11-05');
    // CORV-2: EU MDR decided, so its nearest open clock is FDA 803.53, on 6 November.
    await f.reportability.insert(decision({ id: 'd1', issueKey: 'CORV-2', determinationId: 'r2' }));
    // CORV-4: both regimes decided, so every clock is closed.
    await f.reportability.insert(decision({ id: 'd2', issueKey: 'CORV-4', determinationId: 'r4' }));
    await f.reportability.insert(
      decision({ id: 'd3', issueKey: 'CORV-4', determinationId: 'r4', regime: 'FDA' }),
    );
    const answer = await reportabilityPending({}, f.deps);
    // By day 0 CORV-2 would come first; by the nearest unconditional deadline CORV-1 (Art. 87(3),
    // 16 Nov) does: CORV-2's EU MDR is decided, so its nearest is FDA 803.50(a), 29 Nov. The
    // conditional 803.53 (6 Nov) and Art. 87(4) never set the order (fix round 1, B1).
    expect(answer.items.map((i) => i.issueKey)).toEqual(['CORV-1', 'CORV-2']);
    const corv2 = answer.items[1];
    expect(corv2?.reportability).toEqual([
      {
        regime: 'FDA',
        outcome: 'NONE',
        reportedOn: null,
        reference: null,
        rationale: null,
        decidedBy: null,
        decidedAt: null,
      },
      {
        regime: 'EU_MDR',
        outcome: 'NOT_APPLICABLE',
        reportedOn: null,
        reference: null,
        rationale: 'Not sold in the EU.',
        decidedBy: 'Rae Reviewer',
        decidedAt: '2026-11-29T10:00:00.000Z',
      },
    ]);
    expect(corv2?.clocks.filter((c) => c.status !== 'closed').map((c) => [c.rule, c.due])).toEqual([
      ['21 CFR 803.50(a)', '2026-11-29'],
      ['21 CFR 803.53', '2026-11-06'],
    ]);
  });

  it('keeps a complaint whose only decisions were on an older determination', async () => {
    const f = actionDeps();
    await f.determinations.insert(
      record({ id: 'r1', issueKey: 'CORV-1', dayZero: '2026-11-01' }),
      'r1',
    );
    await f.determinations.insert(
      record({
        id: 'r1b',
        issueKey: 'CORV-1',
        dayZero: '2026-11-01',
        decidedAt: '2026-11-30T05:00:00.000Z',
        supersedesId: 'r1',
      }),
      'r1b',
    );
    await f.reportability.insert(decision({ id: 'd1' }));
    await f.reportability.insert(decision({ id: 'd2', regime: 'FDA' }));
    const answer = await reportabilityPending({}, f.deps);
    expect(answer.items.map((i) => i.issueKey)).toEqual(['CORV-1']);
    expect(answer.items[0]?.reportability.map((r) => r.outcome)).toEqual(['NONE', 'NONE']);
  });
});
