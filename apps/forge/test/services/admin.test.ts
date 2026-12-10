import { describe, expect, it } from 'vitest';
import { gateRule, isGateRule } from '../../src/domain/gate';
import type { Json } from '../../src/domain/json';
import {
  changeGate,
  checkGate,
  findUsers,
  gateStatus,
  getAdminState,
  saveSettings,
  startEval,
} from '../../src/services/admin';
import { fakeDeps } from '../fakes';

const admin = { accountId: 'acc-admin' };
const t = (id: string, to: string, validators: Json[] = []): Json => ({
  id,
  name: `to ${to}`,
  toStatusReference: to,
  validators,
});
const statuses = [
  { id: '1', name: 'Waiting for support', statusCategory: 'TODO', statusReference: 'r-new' },
  { id: '3', name: 'Resolved', statusCategory: 'DONE', statusReference: 'r-done' },
  { id: '4', name: 'Canceled', statusCategory: 'DONE', statusReference: 'r-cancel' },
];
const workflow = (id: string, name: string): Json => ({
  id,
  name,
  version: { id: `v-${id}`, versionNumber: 1 },
  statuses: statuses.map((s) => ({ statusReference: s.statusReference })),
  transitions: [t('21', 'r-done'), t('31', 'r-cancel')],
});

function setup() {
  const f = fakeDeps();
  f.gates.bundle = {
    statuses,
    workflows: [workflow('w1', 'NRT: Service Request Fulfilment workflow'), workflow('w2', 'jira')],
  };
  f.gates.usages.set('w1', { otherProjects: 0, issueTypeIds: ['10001'] });
  f.gates.usages.set('w2', { otherProjects: 3, issueTypeIds: ['10005'] });
  return f;
}

describe('admin access', () => {
  it('refuses anyone who is not a Jira admin', async () => {
    const f = setup();
    f.gates.admin = false;
    await expect(getAdminState(f.deps)).rejects.toThrow(/Only Jira admins/);
    await expect(changeGate('NRT', 'attach', f.deps)).rejects.toThrow(/Only Jira admins/);
  });
});

describe('settings', () => {
  it('shows reviewers by name, usage, the model and the environment', async () => {
    const f = setup();
    f.issues.names.set('acc-reviewer', 'Riley Reviewer');
    const state = await getAdminState(f.deps);
    expect(state.settings.reviewers).toEqual([
      { accountId: 'acc-reviewer', displayName: 'Riley Reviewer' },
    ]);
    expect(state).toMatchObject({
      development: true,
      llm: { enabled: true, usedToday: 0, cap: 300, model: 'claude-haiku-5-5' },
    });
  });
  it('normalizes keys, checks projects exist and defaults the reviewer list to the caller', async () => {
    const f = setup();
    const state = await saveSettings(
      admin,
      { protectedProjects: [' nrt '], reviewers: [], dailyLlmCap: 150 },
      f.deps,
    );
    expect(f.settings.value).toEqual({
      protectedProjects: ['NRT'],
      reviewers: ['acc-admin'],
      dailyLlmCap: 150,
      scanWindowDays: 90,
      lotThreshold: 3,
      reportingRegimes: ['FDA', 'EU_MDR'],
    });
    expect(state.llm.cap).toBe(150);
    expect(state.settings).toMatchObject({ scanWindowDays: 90, lotThreshold: 3 });
    await expect(
      saveSettings(admin, { protectedProjects: ['NOPE'], reviewers: [], dailyLlmCap: 1 }, f.deps),
    ).rejects.toThrow('Project NOPE was not found.');
  });
  it('shows and saves the Night round window and the lot threshold', async () => {
    const f = setup();
    const base = { protectedProjects: ['NRT'], reviewers: ['acc-reviewer'], dailyLlmCap: 300 };
    const state = await saveSettings(
      admin,
      { ...base, scanWindowDays: 365, lotThreshold: 5 },
      f.deps,
    );
    expect(state.settings).toMatchObject({ scanWindowDays: 365, lotThreshold: 5 });
    expect(f.settings.value).toMatchObject({ scanWindowDays: 365, lotThreshold: 5 });
    // A save without them (the Plan 3 form) keeps what was saved.
    await saveSettings(admin, base, f.deps);
    expect(f.settings.value).toMatchObject({ scanWindowDays: 365, lotThreshold: 5 });
    await expect(saveSettings(admin, { ...base, scanWindowDays: 60 }, f.deps)).rejects.toThrow(
      'Choose a window of 30, 90 or 365 days.',
    );
    await expect(saveSettings(admin, { ...base, lotThreshold: 0 }, f.deps)).rejects.toThrow(
      'The lot threshold is a whole number from 1 to 50.',
    );
  });

  it('shows and saves the Reporting regimes, FDA, EU MDR or both (spec 2026-12-11)', async () => {
    const f = setup();
    const base = { protectedProjects: ['NRT'], reviewers: ['acc-reviewer'], dailyLlmCap: 300 };
    expect((await getAdminState(f.deps)).settings.reportingRegimes).toEqual(['FDA', 'EU_MDR']);
    const state = await saveSettings(admin, { ...base, reportingRegimes: ['EU_MDR'] }, f.deps);
    expect(state.settings.reportingRegimes).toEqual(['EU_MDR']);
    expect(f.settings.value.reportingRegimes).toEqual(['EU_MDR']);
    // A save without it keeps what was saved; a save lists both in the FDA, EU MDR order.
    await saveSettings(admin, base, f.deps);
    expect(f.settings.value.reportingRegimes).toEqual(['EU_MDR']);
    await saveSettings(admin, { ...base, reportingRegimes: ['EU_MDR', 'FDA', 'FDA'] }, f.deps);
    expect(f.settings.value.reportingRegimes).toEqual(['FDA', 'EU_MDR']);
    for (const bad of [[], ['TGA'], 'FDA']) {
      await expect(saveSettings(admin, { ...base, reportingRegimes: bad }, f.deps)).rejects.toThrow(
        'Choose the reporting regimes: FDA, EU MDR or both.',
      );
    }
  });

  // Final review I4: an unprotected project keeps Jira's gate but loses the panel that records.
  it('refuses to stop protecting a project whose gate is still attached', async () => {
    const f = setup();
    const unprotect = { protectedProjects: [], reviewers: [], dailyLlmCap: 150 };
    const refusal =
      'Remove the gate from NRT before you stop protecting it. If it was removed in Jira, read the gate status first.';
    const record = { notGatedIssueTypeIds: [], checkedAt: '2026-11-30T03:00:00.000Z' };
    f.settings.gateRecords.NRT = { state: 'gated', ...record };
    await expect(saveSettings(admin, unprotect, f.deps)).rejects.toThrow(refusal);
    f.settings.gateRecords.NRT = { state: 'partly-gated', ...record };
    await expect(saveSettings(admin, unprotect, f.deps)).rejects.toThrow(refusal);
    expect(f.settings.value.protectedProjects).toEqual(['NRT']);
    f.settings.gateRecords.NRT = { state: 'not-gated', ...record };
    await saveSettings(admin, unprotect, f.deps);
    expect(f.settings.value.protectedProjects).toEqual([]);
  });

  it('searches users with at least two characters', async () => {
    const f = setup();
    f.issues.names.set('acc-1', 'Riley Reviewer');
    expect(await findUsers('r', f.deps)).toEqual([]);
    expect(await findUsers('ril', f.deps)).toEqual([
      { accountId: 'acc-1', displayName: 'Riley Reviewer' },
    ]);
  });
});

describe('the gate', () => {
  it('attaches to the editable, unshared workflow and records the status', async () => {
    const f = setup();
    const change = await changeGate('NRT', 'attach', f.deps);
    expect(change.changed).toEqual(['NRT: Service Request Fulfilment workflow']);
    expect(change.skipped).toEqual([{ name: 'jira', state: 'not-editable' }]);
    const sent = (f.gates.applied[0]?.workflows as Json[] | undefined)?.[0];
    const validators = (sent?.transitions as Json[] | undefined)?.map((x) => x.validators);
    expect(validators).toEqual([[gateRule('app-1', 'env-1')], [gateRule('app-1', 'env-1')]]);
    expect(change.status.state).toBe('partly-gated');
    expect(f.settings.gateRecords.NRT).toMatchObject({
      state: 'partly-gated',
      notGatedIssueTypeIds: ['10005'],
    });
  });
  it('removes the gate it attached', async () => {
    const f = setup();
    await changeGate('NRT', 'attach', f.deps);
    const change = await changeGate('NRT', 'remove', f.deps);
    const sent = (f.gates.applied[1]?.workflows as Json[] | undefined)?.[0];
    expect(
      (sent?.transitions as Json[] | undefined)?.every(
        (x) => !(x.validators as Json[]).some(isGateRule),
      ),
    ).toBe(true);
    expect(change.status.state).toBe('not-gated');
  });
  it('reports Jira validation errors and changes nothing', async () => {
    const f = setup();
    f.gates.applyResult = { ok: false, errors: ['INVALID_TRANSITION'] };
    const change = await changeGate('NRT', 'attach', f.deps);
    expect(change).toMatchObject({ changed: [], errors: ['INVALID_TRANSITION'] });
    expect(change.status.state).toBe('not-gated');
  });
  it('reads the status of an unknown project as an error', async () => {
    await expect(gateStatus('NOPE', setup().deps)).rejects.toThrow('Project NOPE was not found.');
  });
});

describe('checkGate', () => {
  it('walks every Done transition it can reach, Cancel included, then passes with a determination', async () => {
    const f = setup();
    const check = await checkGate('NRT', 'w1', f.deps);
    expect(check.attempts.map((a) => [a.from, a.transition, a.blockedByGate])).toEqual([
      ['Waiting for support', 'Cancel request', true],
      ['In progress', 'Resolve this issue', true],
      ['In progress', 'Cancel request', true],
    ]);
    expect(check).toMatchObject({ leaked: false, passedWithDetermination: true, deleted: true });
    expect(f.gates.created[0]).toEqual({ key: 'NRT-900', issueTypeId: '10001' });
  });
  it('reports a leak when a Done transition goes through without a determination', async () => {
    const f = setup();
    f.gates.gateOn = false;
    const check = await checkGate('NRT', 'w1', f.deps);
    expect(check).toMatchObject({ leaked: true, passedWithDetermination: null, deleted: true });
    expect(check.attempts).toHaveLength(1);
  });
  // Final review C1: the test request counts as a seed only by Nightround's own mark.
  it('marks its test request as a seed while it runs, and clears the mark once it is deleted', async () => {
    const f = setup();
    const marked: boolean[] = [];
    const tryTransition = f.gates.tryTransition.bind(f.gates);
    f.gates.tryTransition = async (key: string, id: string) => {
      marked.push(await f.marks.isSeed(key));
      return tryTransition(key, id);
    };
    await checkGate('NRT', 'w1', f.deps);
    expect(marked).toEqual([true, true, true, true]);
    expect(f.marks.seeds.size).toBe(0);
    const g = setup();
    g.gates.deleteResult = false;
    expect(await checkGate('NRT', 'w1', g.deps)).toMatchObject({ deleted: false });
    expect(await g.marks.isSeed('NRT-900')).toBe(true);
  });
  it('refuses a workflow the project does not use', async () => {
    await expect(checkGate('NRT', 'w9', setup().deps)).rejects.toThrow(/not used by this project/);
  });
});

describe('startEval', () => {
  it('queues a measurement in development only, with the LLM on', async () => {
    const f = setup();
    expect(await startEval('dev', admin, f.deps)).toEqual({ runId: 'rec-1' });
    expect(f.queue.evals).toEqual([{ runId: 'rec-1', set: 'dev', startedBy: 'acc-admin' }]);
    f.llm.flagValue = 'off';
    await expect(startEval('dev', admin, f.deps)).rejects.toThrow(/switched off/);
    const g = setup();
    g.deps.app = {
      info: () => ({ appId: 'a', environmentId: 'e', environmentType: 'PRODUCTION' }),
    };
    await expect(startEval('blind', admin, g.deps)).rejects.toThrow(/development environment/);
  });
});
