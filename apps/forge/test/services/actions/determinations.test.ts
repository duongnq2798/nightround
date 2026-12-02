import { describe, expect, it } from 'vitest';
import { DECISION_SUPPORT } from '../../../src/domain/copy';
import {
  determinationStatus,
  REPORTABILITY_NOTE,
  reportabilityPending,
} from '../../../src/services/actions/determinations';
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
      note: DECISION_SUPPORT,
    });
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
    });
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

  it('lists flagged complaints of the window that the caller can view, oldest day 0 first', async () => {
    const f = await seeded();
    const answer = await reportabilityPending({}, f.deps);
    expect(answer).toMatchObject({ projectKey: 'CORV', days: 90, more: 0 });
    expect(answer.items.map((i) => [i.issueKey, i.dayZero, i.daysSinceDayZero])).toEqual([
      ['CORV-6', '2026-10-15', 46],
      ['CORV-1', '2026-11-01', 29],
    ]);
    expect(answer.items[0]).toMatchObject({ summary: 'Request 6', ae: { malfunction: 'YES' } });
    expect(answer.note).toBe(`${REPORTABILITY_NOTE} ${DECISION_SUPPORT}`);
    expect(REPORTABILITY_NOTE).toBe(
      'Each of these complaints has an adverse-event fact of YES or UNKNOWN, so a person must assess whether it is reportable. Nightround lists them only and draws no conclusion about reporting obligations.',
    );
  });

  it('reads a longer window, and refuses an unprotected project', async () => {
    const f = await seeded();
    const year = await reportabilityPending({ days: '365', projectKey: 'corv' }, f.deps);
    expect(year.items.map((i) => i.issueKey)).toEqual(['CORV-4', 'CORV-6', 'CORV-1']);
    await expect(reportabilityPending({ projectKey: 'NRT' }, f.deps)).rejects.toThrow(
      'Nightround is not active for project NRT.',
    );
  });
});
