import { describe, expect, it } from 'vitest';
import { automationDetermination } from '../../../src/services/actions/determinations';
import { actionDeps } from '../../action-helpers';
import { record } from '../../factories';

describe('automationDetermination (R11)', () => {
  it('gives the rule the determination’s fields, read as the rule actor', async () => {
    const f = actionDeps();
    await f.determinations.insert(record({ issueKey: 'CORV-2', dayZero: '2026-11-20' }), 'h1');
    expect(await automationDetermination({ issueKey: 'CORV-2' }, f.deps)).toEqual({
      outcome: 'COMPLAINT',
      reportabilityNeeded: true,
      daysSinceDayZero: 10,
      decidedAt: '2026-11-30T04:00:00.000Z',
      path: 'reviewer',
      // Spec 2026-12-11: EU MDR Art. 87(4), two days after day 0, is the nearest open clock.
      nextReportingDue: '2026-11-22',
      reportingOverdue: true,
    });
  });

  it('gives the next due date of the open regimes only, and none once every regime is decided', async () => {
    const f = actionDeps();
    await f.determinations.insert(
      record({ id: 'rec-1', issueKey: 'CORV-2', dayZero: '2026-11-20' }),
      'h1',
    );
    const decision = {
      id: 'rd-1',
      issueKey: 'CORV-2',
      determinationId: 'rec-1',
      regime: 'EU_MDR' as const,
      outcome: 'NOT_APPLICABLE' as const,
      reportedOn: null,
      reference: null,
      rationale: null,
      decidedBy: 'acc-reviewer',
      decidedAt: '2026-11-30T05:00:00.000Z',
    };
    await f.reportability.insert(decision);
    // FDA 803.53: five work days after Friday 20 November, Thanksgiving skipped, is today.
    expect(await automationDetermination({ issueKey: 'CORV-2' }, f.deps)).toMatchObject({
      nextReportingDue: '2026-11-30',
      reportingOverdue: false,
    });
    await f.reportability.insert({ ...decision, id: 'rd-2', regime: 'FDA' });
    expect(await automationDetermination({ issueKey: 'CORV-2' }, f.deps)).toMatchObject({
      nextReportingDue: null,
      reportingOverdue: false,
    });
  });

  it('answers NONE with nulls for a request with no record', async () => {
    const f = actionDeps();
    expect(await automationDetermination({ issueKey: 'CORV-3' }, f.deps)).toEqual({
      outcome: 'NONE',
      reportabilityNeeded: false,
      daysSinceDayZero: null,
      decidedAt: null,
      path: null,
      nextReportingDue: null,
      reportingOverdue: false,
    });
  });

  it('returns a refusal as errors, so the rule’s audit log shows why', async () => {
    const f = actionDeps();
    expect(await automationDetermination({ issueKey: '{{issue.key}}' }, f.deps)).toEqual({
      errors: [{ message: 'Give a request key such as CORV-123.' }],
    });
    f.search.hidden.add('CORV-4');
    expect(await automationDetermination({ issueKey: 'CORV-4' }, f.deps)).toEqual({
      errors: [{ message: 'You cannot view CORV-4, or it does not exist.' }],
    });
  });
});
