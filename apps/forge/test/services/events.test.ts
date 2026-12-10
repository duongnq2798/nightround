import { determinationHash } from '@nightround/contract/hash';
import { describe, expect, it } from 'vitest';
import { toProperty } from '../../src/domain/determination';
import type { TransitionOption } from '../../src/domain/safety-net';
import { parseSettings, parseSetup } from '../../src/domain/settings';
import {
  onIssueCommented,
  onIssueCreated,
  onIssueUpdated,
  runSafetyNet,
  verifyDetermination,
} from '../../src/services/events';
import { record, snapshot } from '../factories';
import { fakeDeps } from '../fakes';

const reopen: TransitionOption[] = [
  { id: '41', name: 'Reopen', toName: 'Waiting for support', toCategory: 'new' },
  { id: '51', name: 'Back to work', toName: 'In progress', toCategory: 'indeterminate' },
  { id: '61', name: 'Close', toName: 'Closed', toCategory: 'done' },
];
const resolved = snapshot({ status: { name: 'Resolved', category: 'done' } });
const statusEvent = {
  issue: { key: 'NRT-1' },
  changelog: {
    items: [
      { field: 'status', fieldId: 'status' },
      { field: 'resolution', fieldId: 'resolution' },
    ],
  },
};

function setup(issue = resolved) {
  const f = fakeDeps();
  f.issues.add(issue);
  f.issues.options.set('NRT-1', reopen);
  return f;
}

describe('triggers', () => {
  it('queue a triage job for a new ticket or comment in a protected project', async () => {
    const f = setup(snapshot());
    expect(await onIssueCreated({ issue: { key: 'NRT-1' } }, f.deps)).toBe(true);
    expect(await onIssueCommented({ issue: { key: 'NRT-1' } }, f.deps)).toBe(true);
    expect(f.queue.triage.map((j) => j.reason)).toEqual(['created', 'commented']);
    expect(await f.pending.get('NRT-1')).toEqual({ at: f.time.now.getTime() });
  });
  it('skip other projects, events the app caused, and seeding runs', async () => {
    const f = setup(snapshot());
    expect(await onIssueCreated({ issue: { key: 'CORV-1' } }, f.deps)).toBe(false);
    expect(await onIssueCreated({ issue: { key: 'NRT-1' }, selfGenerated: true }, f.deps)).toBe(
      false,
    );
    f.settings.setupValue = parseSetup({ seedingInProgress: true });
    expect(await onIssueCreated({ issue: { key: 'NRT-1' } }, f.deps)).toBe(false);
    expect(f.queue.triage).toHaveLength(0);
  });
  it('pause only the demo project during a demo load', async () => {
    const f = setup(snapshot());
    f.settings.value = parseSettings({ protectedProjects: ['NRT', 'CORV'] });
    f.settings.setupValue = parseSetup({
      seedingInProgress: true,
      seedingUntil: new Date(f.time.now.getTime() + 60_000).toISOString(),
      demo: { projectKey: 'CORV', loaded: 20, total: 400, finishedAt: null },
    });
    expect(await onIssueCreated({ issue: { key: 'CORV-1' } }, f.deps)).toBe(false);
    expect(await onIssueCreated({ issue: { key: 'NRT-1' } }, f.deps)).toBe(true);
    expect(f.queue.triage.map((j) => j.issueKey)).toEqual(['NRT-1']);
  });
  it('re-triage on a summary or description edit only', async () => {
    const f = setup(snapshot());
    const edit = (field: string) => ({
      issue: { key: 'NRT-1' },
      changelog: { items: [{ field, fieldId: field }] },
    });
    expect((await onIssueUpdated(edit('assignee'), f.deps)).queued).toBe(false);
    expect((await onIssueUpdated(edit('description'), f.deps)).queued).toBe(true);
    expect(f.queue.triage.map((j) => j.reason)).toEqual(['updated']);
  });
});

describe('the safety net', () => {
  it('reopens a ticket resolved without a determination, into an in-progress status', async () => {
    const f = setup();
    const { safetyNet } = await onIssueUpdated(statusEvent, f.deps);
    expect(safetyNet).toEqual({
      action: 'reopened',
      state: 'none',
      transition: 'Back to work',
      deletedPublicComment: false,
    });
    expect(f.issues.moves).toEqual([{ key: 'NRT-1', id: '51' }]);
    expect(f.issues.comments[0]?.text).toMatch(/^Nightround reopened this request/);
  });

  it('runs for another protected project during a demo load, and skips the demo project', async () => {
    const f = setup();
    f.settings.value = parseSettings({ protectedProjects: ['NRT', 'CORV'] });
    f.settings.setupValue = parseSetup({
      seedingInProgress: true,
      seedingUntil: new Date(f.time.now.getTime() + 60_000).toISOString(),
      demo: { projectKey: 'CORV', loaded: 20, total: 400, finishedAt: null },
    });
    expect(await runSafetyNet('CORV-1', f.deps)).toEqual({ action: 'skipped', reason: 'seeding' });
    expect(await runSafetyNet('NRT-1', f.deps)).toMatchObject({ action: 'reopened' });
  });

  it('leaves a ticket with a valid determination alone', async () => {
    const stored = record();
    const f = setup(
      snapshot({
        status: { name: 'Resolved', category: 'done' },
        properties: { triage: null, determination: toProperty(stored), seed: null },
      }),
    );
    await f.determinations.insert(stored, 'h');
    expect(await runSafetyNet('NRT-1', f.deps)).toEqual({ action: 'none', state: 'ok' });
    expect(f.issues.moves).toHaveLength(0);
  });

  it('reopens a ticket whose property was forged: well-formed, no record', async () => {
    const forged = toProperty(record({ id: 'made-up' }));
    const f = setup(
      snapshot({
        status: { name: 'Resolved', category: 'done' },
        properties: { triage: null, determination: forged, seed: null },
      }),
    );
    const outcome = await runSafetyNet('NRT-1', f.deps);
    expect(outcome).toMatchObject({ action: 'reopened', state: 'no-record' });
    expect(f.issues.comments[0]?.text).toContain('does not match a record Nightround made');
  });

  it("reopens a ticket carrying another ticket's determination", async () => {
    const foreign = record({ issueKey: 'NRT-2' });
    const f = setup(
      snapshot({
        status: { name: 'Resolved', category: 'done' },
        properties: { triage: null, determination: toProperty(foreign), seed: null },
      }),
    );
    await f.determinations.insert(foreign, 'h');
    expect(await runSafetyNet('NRT-1', f.deps)).toMatchObject({
      action: 'reopened',
      state: 'mismatch',
    });
  });

  it('deletes the comment at once if Jira made it public', async () => {
    const f = setup();
    f.issues.commentPublic = true;
    const outcome = await runSafetyNet('NRT-1', f.deps);
    expect(outcome).toMatchObject({ deletedPublicComment: true });
    expect(f.issues.deletedComments).toEqual([{ key: 'NRT-1', id: '20000' }]);
    expect(f.log.lines.some((l) => l.level === 'warn' && /public/.test(l.message))).toBe(true);
  });

  it('says so when it cannot reopen', async () => {
    const f = setup();
    f.issues.options.set('NRT-1', [reopen[2] as TransitionOption]);
    expect(await runSafetyNet('NRT-1', f.deps)).toMatchObject({
      action: 'not-reopened',
      transition: null,
    });
    expect(f.issues.comments[0]?.text).toContain('could not reopen it');
    const g = setup();
    g.issues.failTransition = true;
    expect(await runSafetyNet('NRT-1', g.deps)).toMatchObject({
      action: 'not-reopened',
      transition: 'Back to work',
    });
  });

  it('skips open tickets, historical seeds and unprotected projects', async () => {
    expect(await runSafetyNet('NRT-1', setup(snapshot()).deps)).toEqual({
      action: 'skipped',
      reason: 'not-done',
    });
    const seed = { schemaVersion: 1, id: 's', historical: true };
    const f = setup(
      snapshot({
        status: { name: 'Resolved', category: 'done' },
        properties: { triage: null, determination: null, seed },
      }),
    );
    await f.marks.markSeed('NRT-1');
    expect(await runSafetyNet('NRT-1', f.deps)).toEqual({
      action: 'skipped',
      reason: 'historical-seed',
    });
    expect(await runSafetyNet('CORV-1', f.deps)).toEqual({
      action: 'skipped',
      reason: 'not-protected',
    });
  });

  // Final review C1: anyone who can edit a request can write a seed property on it.
  it('reopens a resolved request whose seed property Nightround never marked', async () => {
    const seed = { schemaVersion: 1, id: 's', historical: true };
    const f = setup(
      snapshot({
        status: { name: 'Resolved', category: 'done' },
        properties: { triage: null, determination: null, seed },
      }),
    );
    expect(await runSafetyNet('NRT-1', f.deps)).toMatchObject({
      action: 'reopened',
      state: 'none',
    });
  });
});

describe('verifyDetermination', () => {
  it('flags a property that mirrors a superseded record', async () => {
    const f = fakeDeps();
    const old = record();
    const newer = record({
      id: 'rec-2',
      decidedAt: '2026-11-30T05:00:00.000Z',
      supersedesId: 'rec-1',
    });
    await f.determinations.insert(old, 'h1');
    await f.determinations.insert(newer, 'h2');
    expect(await verifyDetermination('NRT-1', toProperty(old), f.determinations)).toBe('mismatch');
    expect(await verifyDetermination('NRT-1', toProperty(newer), f.determinations)).toBe('ok');
    expect(await verifyDetermination('NRT-1', null, f.determinations)).toBe('no-property');
  });

  it('checks a property and a record both erased against the hash stored with the record', async () => {
    const f = fakeDeps();
    const original = record();
    await f.determinations.insert(
      { ...original, decidedBy: 'erased-account' },
      determinationHash(original),
    );
    const property = { ...toProperty(original), decidedBy: 'erased-account' };
    expect(await verifyDetermination('NRT-1', property, f.determinations)).toBe('ok');
    const forged = { ...property, hash: 'f'.repeat(64) };
    expect(await verifyDetermination('NRT-1', forged, f.determinations)).toBe('mismatch');
    // Only the record erased: the property still names the recorder, pinned by the stored hash.
    expect(await verifyDetermination('NRT-1', toProperty(original), f.determinations)).toBe('ok');
    const otherRecorder = { ...original, decidedBy: 'acc-other' };
    const misattributed = {
      ...toProperty(original),
      decidedBy: 'acc-other',
      hash: determinationHash(otherRecorder),
    };
    expect(await verifyDetermination('NRT-1', misattributed, f.determinations)).toBe('mismatch');
  });
});
