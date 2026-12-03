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
