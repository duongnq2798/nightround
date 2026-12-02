import { describe, expect, it } from 'vitest';
import { reopenNote } from '../../src/domain/note';
import { parseSettings } from '../../src/domain/settings';
import type { FindingRow, ScanRow } from '../../src/ports';
import {
  dismissFinding,
  exportFindings,
  getFindings,
  getLots,
  getNightRound,
  reopenFindings,
} from '../../src/services/night-round-view';
import { snapshot } from '../factories';
import { fakeDeps } from '../fakes';

const reviewer = { projectKey: 'CORV', accountId: 'acc-reviewer' };
const MISSING_SCAN_ID = 'Invalid input: expected string, received undefined';
const agent = { projectKey: 'CORV', accountId: 'acc-agent' };

const open = { id: '11', name: 'Reopen', toName: 'In progress', toCategory: 'indeterminate' };
const closeOnly = { id: '31', name: 'Cancel', toName: 'Canceled', toCategory: 'done' };

function finding(key: string, overrides: Partial<FindingRow> = {}): FindingRow {
  return {
    scanId: 'scan-2',
    issueKey: key,
    position: Number(key.split('-')[1]),
    score: 50,
    verdict: 'possible',
    harmSignal: false,
    held: false,
    evidence: [{ quote: 'alarm went off', source: 'description' }],
    categories: ['performance'],
    lots: ['2406A'],
    mode: 'hybrid',
    resolvedAt: '2026-11-01',
    closedBy: 'acc-closer',
    status: 'open',
    actor: null,
    reason: null,
    updatedAt: '2026-11-30T00:00:00.000Z',
    contentHash: null,
    carriedFrom: null,
    ...overrides,
  };
}

/** A project CORV with a finished scan (#12) and findings on CORV-1..n, all visible to the user. */
async function setup(keys: string[] = ['CORV-1', 'CORV-2', 'CORV-3', 'CORV-4']) {
  const f = fakeDeps();
  f.settings.value = parseSettings({
    protectedProjects: ['CORV'],
    reviewers: ['acc-reviewer'],
    lotThreshold: 3,
  });
  const scan: ScanRow = {
    id: 'scan-2',
    seq: 12,
    projectKey: 'CORV',
    windowDays: 90,
    startedBy: 'acc-reviewer',
    startedAt: '2026-11-30T01:00:00.000Z',
    finishedAt: '2026-11-30T01:05:00.000Z',
    status: 'done',
    issueIds: null,
    cursor: 0,
    total: keys.length,
    capped: false,
    reviewed: keys.length,
    evaluated: 0,
    candidates: keys.length,
    held: 0,
    skipped: 0,
    llmCalls: 0,
    error: null,
    updatedAt: '2026-11-30T03:00:00.000Z',
  };
  f.scans.rows.set(scan.id, scan);
  for (const key of keys) await f.findings.insert(finding(key));
  f.search.issues = keys.map((key) => ({
    ...snapshot({ key, projectKey: 'CORV', summary: `Summary of ${key}` }),
    resolved: '2026-11-01',
  }));
  f.issues.names.set('acc-closer', 'Casey Closer');
  f.issues.names.set('acc-reviewer', 'Rae Reviewer');
  return f;
}

describe('getNightRound', () => {
  it('carries the lot threshold and window for the Lots tab', async () => {
    const f = await setup(['CORV-1']);
    expect(await getNightRound(reviewer, f.deps)).toMatchObject({
      lotThreshold: 3,
      lotWindowDays: 30,
    });
    const other = { projectKey: 'OTHER', accountId: 'acc-agent' };
    expect(await getNightRound(other, f.deps)).toMatchObject({
      lotThreshold: 3,
      lotWindowDays: 30,
    });
  });

  it('shows the skipped count and a carried dismissal', async () => {
    const f = await setup(['CORV-1']);
    const scan = f.scans.rows.get('scan-2');
    if (scan) scan.skipped = 2;
    const row = f.findings.rows[0];
    if (row) {
      Object.assign(row, {
        status: 'dismissed',
        actor: 'acc-reviewer',
        reason: 'Spare part',
        carriedFrom: 11,
      });
    }
    const state = await getNightRound(reviewer, f.deps);
    expect(state.scan?.skipped).toBe(2);
    expect(state.findings[0]).toMatchObject({
      status: 'dismissed',
      actorName: 'Rae Reviewer',
      carriedFrom: 11,
    });
  });

  it('shows held findings last, marked, and counts them on the scan', async () => {
    const f = await setup(['CORV-1', 'CORV-2']);
    await f.findings.insert(finding('CORV-3', { harmSignal: true, held: true, score: 95 }));
    f.search.issues.push({
      ...snapshot({ key: 'CORV-3', projectKey: 'CORV', summary: 'Held' }),
      resolved: null,
    });
    const scan = f.scans.rows.get('scan-2');
    if (scan) scan.held = 1;
    const state = await getNightRound(reviewer, f.deps);
    expect(state.findings.map((v) => [v.issueKey, v.held])).toEqual([
      ['CORV-1', false],
      ['CORV-2', false],
      ['CORV-3', true],
    ]);
    expect(state.scan).toMatchObject({ held: 1 });
  });

  it('shows the findings of the latest scan, in order, with names and summaries', async () => {
    const f = await setup(['CORV-1', 'CORV-2']);
    await f.findings.insert(finding('CORV-5', { harmSignal: true }));
    f.search.issues.push({
      ...snapshot({ key: 'CORV-5', projectKey: 'CORV', summary: 'Harm' }),
      resolved: null,
    });
    const state = await getNightRound(reviewer, f.deps);
    expect(state).toMatchObject({
      projectKey: 'CORV',
      protectedProject: true,
      canDismiss: true,
      maxScansPerDay: 3,
      maxIssues: 500,
      notVisible: 0,
      scan: { id: 'scan-2', seq: 12, status: 'done' },
    });
    expect(state.findings.map((v) => v.issueKey)).toEqual(['CORV-5', 'CORV-1', 'CORV-2']);
    expect(state.findings[1]).toMatchObject({
      summary: 'Summary of CORV-1',
      closedByName: 'Casey Closer',
      quote: 'alarm went off',
      quoteSource: 'description',
      status: 'open',
    });
    expect((await getNightRound(agent, f.deps)).canDismiss).toBe(false);
  });

  it('keeps only requests the user can view and counts the rest (Review Focus 2)', async () => {
    const f = await setup();
    f.search.issues = f.search.issues.filter((i) => i.key !== 'CORV-2' && i.key !== 'CORV-4');
    const state = await getNightRound(agent, f.deps);
    expect(state.findings.map((v) => v.issueKey)).toEqual(['CORV-1', 'CORV-3']);
    expect(state.notVisible).toBe(2);
  });

  it('answers with no scan and no findings before the first Night round', async () => {
    const f = fakeDeps();
    f.settings.value = parseSettings({ protectedProjects: ['CORV'] });
    expect(await getNightRound(agent, f.deps)).toMatchObject({
      protectedProject: true,
      scan: null,
      findings: [],
      notVisible: 0,
    });
  });

  it('does not read scans for a project that is not protected', async () => {
    const f = await setup();
    let read = false;
    f.scans.latest = async () => {
      read = true;
      return null;
    };
    const state = await getNightRound({ projectKey: 'OTHER', accountId: 'acc-agent' }, f.deps);
    expect(state).toMatchObject({ protectedProject: false, scan: null, findings: [] });
    expect(read).toBe(false);
  });

  it('reads a running scan with no recent heartbeat as partial', async () => {
    const f = await setup(['CORV-1']);
    await f.scans.update('scan-2', { status: 'running', updatedAt: '2026-11-30T02:00:00.000Z' });
    expect((await getNightRound(agent, f.deps)).scan?.status).toBe('partial');
  });
});

describe('the light first call (R17)', () => {
  it('reads the scan but no finding, no search and no name', async () => {
    const f = await setup();
    let searched = 0;
    const visible = f.search.visible.bind(f.search);
    f.search.visible = async (keys) => {
      searched += 1;
      return visible(keys);
    };
    const state = await getNightRound(reviewer, f.deps, { light: true });
    expect(state).toMatchObject({ findings: [], notVisible: 0, findingsLoaded: false });
    expect(state.scan).toMatchObject({ id: 'scan-2', seq: 12, candidates: 4 });
    expect(searched).toBe(0);
    expect(f.issues.nameReads).toEqual([]);
  });

  it('answers loaded when there is nothing to load, and never reads an unprotected project’s scans', async () => {
    const f = await setup();
    expect((await getNightRound(reviewer, f.deps, { light: true })).findingsLoaded).toBe(false);
    f.scans.rows.clear();
    expect(await getNightRound(reviewer, f.deps, { light: true })).toMatchObject({
      scan: null,
      findingsLoaded: true,
    });
    const other = { projectKey: 'OTHER', accountId: 'acc-agent' };
    let latestReads = 0;
    const latest = f.scans.latest.bind(f.scans);
    f.scans.latest = async (key) => {
      latestReads += 1;
      return latest(key);
    };
    expect(await getNightRound(other, f.deps, { light: true })).toMatchObject({
      protectedProject: false,
      findingsLoaded: true,
    });
    expect(latestReads).toBe(0);
  });

  it('keeps the full call as it was, marked loaded', async () => {
    const f = await setup();
    const state = await getNightRound(reviewer, f.deps);
    expect(state.findingsLoaded).toBe(true);
    expect(state.findings).toHaveLength(4);
  });
});

describe('getFindings (R17)', () => {
  it('returns what the full call would, for the round the page shows', async () => {
    const f = await setup();
    f.search.hidden.add('CORV-4');
    const full = await getNightRound(reviewer, f.deps);
    expect(await getFindings(reviewer, { scanId: 'scan-2' }, f.deps)).toEqual({
      scanId: 'scan-2',
      findings: full.findings,
      notVisible: 1,
    });
  });

  it('refuses another project’s round, an unprotected project and a bad payload', async () => {
    const f = await setup();
    const other = { projectKey: 'NRT', accountId: 'acc-agent' };
    f.settings.value.protectedProjects = ['CORV', 'NRT'];
    await expect(getFindings(other, { scanId: 'scan-2' }, f.deps)).rejects.toThrow(
      'That night round was not found. Reload the page.',
    );
    f.settings.value.protectedProjects = [];
    await expect(getFindings(reviewer, { scanId: 'scan-2' }, f.deps)).rejects.toThrow(
      'Nightround is not active for this project.',
    );
    f.settings.value.protectedProjects = ['CORV'];
    await expect(getFindings(reviewer, {}, f.deps)).rejects.toThrow(MISSING_SCAN_ID);
  });
});

describe('reopenFindings', () => {
  // Review Focus 5: one moved and commented, one with no transition, one Jira refuses, one whose
  // note came back public. Only the first and the last become reopened.
  it('gives each key its own result and acts only on the ones that moved', async () => {
    const f = await setup();
    f.issues.options.set('CORV-1', [closeOnly, open]);
    f.issues.options.set('CORV-2', [closeOnly]);
    f.issues.options.set('CORV-3', [open]);
    f.issues.options.set('CORV-4', [open]);
    f.issues.failUserTransition.add('CORV-3');
    f.issues.publicUserComment.add('CORV-4');
    for (const key of ['CORV-1', 'CORV-2', 'CORV-3', 'CORV-4']) await f.marks.markSeed(key);

    const { results, state } = await reopenFindings(
      agent,
      { scanId: 'scan-2', issueKeys: ['CORV-1', 'CORV-2', 'CORV-3', 'CORV-4'] },
      f.deps,
    );

    expect(results.map((r) => [r.issueKey, r.ok])).toEqual([
      ['CORV-1', true],
      ['CORV-2', false],
      ['CORV-3', false],
      ['CORV-4', true],
    ]);
    expect(results[0]?.message).toBeNull();
    expect(results[1]?.message).toBe('No transition back to an open status.');
    expect(results[2]?.message).toBe('HTTP 400 Transition refused');
    expect(results[3]?.message).toMatch(/note came back public/);

    expect(f.issues.userMoves).toEqual([
      { key: 'CORV-1', id: '11' },
      { key: 'CORV-4', id: '11' },
    ]);
    expect(f.issues.userComments.map((c) => [c.key, c.text])).toEqual([
      ['CORV-1', reopenNote(12)],
      ['CORV-4', reopenNote(12)],
    ]);
    expect(f.issues.userDeletedComments).toEqual([{ key: 'CORV-4', id: '30001' }]);
    expect(f.issues.moves).toEqual([]);
    expect(f.issues.comments).toEqual([]);

    expect([...f.marks.seeds].sort()).toEqual(['CORV-2', 'CORV-3']);
    expect(f.queue.triage.map((j) => [j.issueKey, j.reason, j.requestedBy])).toEqual([
      ['CORV-1', 'reopened', 'acc-agent'],
      ['CORV-4', 'reopened', 'acc-agent'],
    ]);
    const status = Object.fromEntries(state.findings.map((v) => [v.issueKey, v.status]));
    expect(status).toEqual({
      'CORV-1': 'reopened',
      'CORV-2': 'open',
      'CORV-3': 'open',
      'CORV-4': 'reopened',
    });
  });

  it('cuts a Jira error to 120 characters', async () => {
    const f = await setup(['CORV-1']);
    f.issues.options.set('CORV-1', [open]);
    f.issues.transitionAsUser = async () => {
      throw new Error('x'.repeat(500));
    };
    const { results } = await reopenFindings(
      agent,
      { scanId: 'scan-2', issueKeys: ['CORV-1'] },
      f.deps,
    );
    expect(results[0]?.message).toHaveLength(120);
  });

  it('still marks the finding reopened when only the note fails, and says the note is missing', async () => {
    const f = await setup(['CORV-1']);
    f.issues.options.set('CORV-1', [open]);
    f.issues.failUserComment.add('CORV-1');
    const { results, state } = await reopenFindings(
      agent,
      { scanId: 'scan-2', issueKeys: ['CORV-1'] },
      f.deps,
    );
    expect(results[0]).toMatchObject({ ok: true });
    expect(results[0]?.message).toMatch(/note could not be added/);
    expect(state.findings[0]?.status).toBe('reopened');
    expect(f.queue.triage).toHaveLength(1);
  });

  it('refuses a request that is hidden from the user, handled already, or not in the scan', async () => {
    const f = await setup(['CORV-1', 'CORV-2']);
    f.issues.options.set('CORV-1', [open]);
    f.issues.options.set('CORV-2', [open]);
    f.search.issues = f.search.issues.filter((i) => i.key !== 'CORV-1');
    await f.findings.setStatus('scan-2', 'CORV-2', {
      status: 'dismissed',
      actor: 'acc-reviewer',
      reason: 'x',
      at: '2026-11-30T05:00:00.000Z',
    });
    const { results } = await reopenFindings(
      agent,
      { scanId: 'scan-2', issueKeys: ['CORV-1', 'CORV-2', 'CORV-9'] },
      f.deps,
    );
    expect(results.every((r) => !r.ok)).toBe(true);
    expect(results[0]?.message).toMatch(/cannot view/);
    expect(results[1]?.message).toMatch(/already handled/);
    expect(results[2]?.message).toMatch(/not in the night round/);
    expect(f.issues.userMoves).toEqual([]);
  });

  it('does not move or comment on a request that is no longer in Done, and still marks it reopened', async () => {
    const f = await setup(['CORV-1']);
    f.issues.options.set('CORV-1', [open]);
    f.issues.add(
      snapshot({
        key: 'CORV-1',
        projectKey: 'CORV',
        status: { name: 'In progress', category: 'indeterminate' },
      }),
    );
    await f.marks.markSeed('CORV-1');
    const { results, state } = await reopenFindings(
      agent,
      { scanId: 'scan-2', issueKeys: ['CORV-1'] },
      f.deps,
    );
    expect(results[0]).toEqual({
      issueKey: 'CORV-1',
      ok: true,
      message: 'Already open in Jira; marked reopened.',
    });
    expect(f.issues.reads.some((r) => r.key === 'CORV-1' && r.as === 'user')).toBe(true);
    expect(f.issues.userMoves).toEqual([]);
    expect(f.issues.userComments).toEqual([]);
    expect(state.findings[0]?.status).toBe('reopened');
    expect(f.queue.triage.map((j) => [j.issueKey, j.reason])).toEqual([['CORV-1', 'reopened']]);
  });

  it('moves and comments as before on a request still in Done', async () => {
    const f = await setup(['CORV-1']);
    f.issues.options.set('CORV-1', [open]);
    f.issues.add(
      snapshot({ key: 'CORV-1', projectKey: 'CORV', status: { name: 'Closed', category: 'done' } }),
    );
    const { results } = await reopenFindings(
      agent,
      { scanId: 'scan-2', issueKeys: ['CORV-1'] },
      f.deps,
    );
    expect(results[0]).toMatchObject({ ok: true, message: null });
    expect(f.issues.userMoves).toEqual([{ key: 'CORV-1', id: '11' }]);
    expect(f.issues.userComments).toHaveLength(1);
  });

  it('refuses an empty list, a long list, and a scan of another project', async () => {
    const f = await setup(['CORV-1']);
    f.settings.value.protectedProjects = ['CORV', 'NRT'];
    await expect(
      reopenFindings(agent, { scanId: 'scan-2', issueKeys: [] }, f.deps),
    ).rejects.toThrow(/at least one/);
    const many = Array.from({ length: 11 }, (_, i) => `CORV-${i + 1}`);
    await expect(
      reopenFindings(agent, { scanId: 'scan-2', issueKeys: many }, f.deps),
    ).rejects.toThrow(/at most 10/);
    await expect(
      reopenFindings(
        { projectKey: 'NRT', accountId: 'acc-agent' },
        { scanId: 'scan-2', issueKeys: ['CORV-1'] },
        f.deps,
      ),
    ).rejects.toThrow('That night round was not found. Reload the page.');
    expect((await f.findings.list('scan-2'))[0]?.status).toBe('open');
  });

  it('says so when someone else handled the finding while the request was reopening', async () => {
    const f = await setup(['CORV-1']);
    f.issues.options.set('CORV-1', [open]);
    f.findings.setStatus = async () => false;
    const { results } = await reopenFindings(
      agent,
      { scanId: 'scan-2', issueKeys: ['CORV-1'] },
      f.deps,
    );
    expect(results[0]).toMatchObject({ ok: true });
    expect(results[0]?.message).toMatch(/handled by someone else/);
  });

  it('logs keys and counts, never ticket text', async () => {
    const f = await setup(['CORV-1']);
    f.issues.options.set('CORV-1', [open]);
    await reopenFindings(agent, { scanId: 'scan-2', issueKeys: ['CORV-1'] }, f.deps);
    const logged = JSON.stringify(f.log.lines);
    expect(logged).not.toContain('Summary of');
    expect(logged).not.toContain('alarm went off');
  });
});

describe('dismissFinding', () => {
  it('lets a reviewer dismiss an open finding with a reason', async () => {
    const f = await setup(['CORV-1']);
    const state = await dismissFinding(
      reviewer,
      { scanId: 'scan-2', issueKey: 'CORV-1', reason: '  Handled in CAPA-7  ' },
      f.deps,
    );
    expect(state.findings[0]).toMatchObject({
      status: 'dismissed',
      reason: 'Handled in CAPA-7',
      actorName: 'Rae Reviewer',
    });
  });

  it('refuses a person who is not a reviewer', async () => {
    const f = await setup(['CORV-1']);
    await expect(
      dismissFinding(agent, { scanId: 'scan-2', issueKey: 'CORV-1', reason: 'x' }, f.deps),
    ).rejects.toThrow('Only complaint reviewers can dismiss a finding.');
    expect((await f.findings.list('scan-2'))[0]?.status).toBe('open');
  });

  it('refuses an empty reason', async () => {
    const f = await setup(['CORV-1']);
    await expect(
      dismissFinding(reviewer, { scanId: 'scan-2', issueKey: 'CORV-1', reason: '   ' }, f.deps),
    ).rejects.toThrow('Give a reason for dismissing this finding.');
  });

  it('refuses a request the user cannot view, and leaves the finding open', async () => {
    const f = await setup(['CORV-1']);
    f.search.issues = [];
    await expect(
      dismissFinding(reviewer, { scanId: 'scan-2', issueKey: 'CORV-1', reason: 'x' }, f.deps),
    ).rejects.toThrow('You cannot view this request, so Nightround left it alone.');
    expect((await f.findings.list('scan-2'))[0]?.status).toBe('open');
  });

  it('refuses when another action took the finding first', async () => {
    const f = await setup(['CORV-1']);
    f.findings.setStatus = async () => false;
    await expect(
      dismissFinding(reviewer, { scanId: 'scan-2', issueKey: 'CORV-1', reason: 'x' }, f.deps),
    ).rejects.toThrow('Only open findings can be dismissed. Reload the page.');
  });

  it('refuses a scan of another project', async () => {
    const f = await setup(['CORV-1']);
    f.settings.value.protectedProjects = ['CORV', 'NRT'];
    f.settings.value.reviewers = ['acc-reviewer'];
    await expect(
      dismissFinding(
        { projectKey: 'NRT', accountId: 'acc-reviewer' },
        { scanId: 'scan-2', issueKey: 'CORV-1', reason: 'x' },
        f.deps,
      ),
    ).rejects.toThrow('That night round was not found. Reload the page.');
    expect((await f.findings.list('scan-2'))[0]?.status).toBe('open');
  });

  it('refuses a finding that was reopened already', async () => {
    const f = await setup(['CORV-1']);
    await f.findings.setStatus('scan-2', 'CORV-1', {
      status: 'reopened',
      actor: 'acc-agent',
      reason: null,
      at: '2026-11-30T05:00:00.000Z',
    });
    await expect(
      dismissFinding(reviewer, { scanId: 'scan-2', issueKey: 'CORV-1', reason: 'x' }, f.deps),
    ).rejects.toThrow('Only open findings can be dismissed. Reload the page.');
  });
});

describe('exportFindings', () => {
  it('exports what the page shows, named after the project and the scan', async () => {
    const f = await setup(['CORV-1', 'CORV-2', 'CORV-3']);
    f.search.issues = f.search.issues.filter((i) => i.key !== 'CORV-2');
    const state = await getNightRound(agent, f.deps);
    const out = await exportFindings(agent, { scanId: 'scan-2' }, f.deps);
    expect(out.filename).toBe('nightround-CORV-12.csv');
    const lines = out.csv.trimEnd().split('\n');
    expect(lines).toHaveLength(1 + state.findings.length);
    expect(lines.slice(1).map((l) => l.split(',')[1])).toEqual(
      state.findings.map((v) => v.issueKey),
    );
    expect(out.csv).not.toContain('CORV-2,');
  });

  it('refuses a scan of another project', async () => {
    const f = await setup(['CORV-1']);
    f.settings.value.protectedProjects = ['CORV', 'NRT'];
    await expect(
      exportFindings({ projectKey: 'NRT', accountId: 'x' }, { scanId: 'scan-2' }, f.deps),
    ).rejects.toThrow('That night round was not found. Reload the page.');
  });
});

describe('getLots', () => {
  it('summarizes the last 30 days of this project with the open findings and the devices', async () => {
    const f = await setup(['CORV-1']);
    const entry = (issueKey: string, receivedAt: string, lot = '2406A') => ({
      issueKey,
      lot,
      udiDi: '00850000000012',
      categories: ['reliability' as const],
      receivedAt,
      outcome: 'COMPLAINT' as const,
    });
    await f.lotIndex.replace('CORV-20', [entry('CORV-20', '2026-11-20')]);
    await f.lotIndex.replace('CORV-21', [entry('CORV-21', '2026-11-25')]);
    await f.lotIndex.replace('CORV-22', [entry('CORV-22', '2026-11-28')]);
    await f.lotIndex.replace('CORV-23', [entry('CORV-23', '2026-10-01')]); // outside the window
    await f.lotIndex.replace('OTHER-1', [entry('OTHER-1', '2026-11-28')]); // another project
    f.devices.info = {
      products: [{ udiDi: '00850000000012', name: 'Corvane Pump', model: 'CP-1' }],
      lots: [],
    };
    const lots = await getLots(agent, f.deps);
    expect(lots).toEqual([
      {
        lot: '2406A',
        udiDi: '00850000000012',
        productName: 'Corvane Pump',
        complaints: 3,
        openFindings: 1,
        considerCapa: true,
        lastReceived: '2026-11-28',
      },
    ]);
  });

  it('does not count an open finding on a request the user cannot view', async () => {
    const f = await setup(['CORV-1', 'CORV-2']);
    f.search.issues = f.search.issues.filter((i) => i.key !== 'CORV-2');
    await f.lotIndex.replace('CORV-20', [
      {
        issueKey: 'CORV-20',
        lot: '2406A',
        udiDi: null,
        categories: ['reliability'],
        receivedAt: '2026-11-28',
        outcome: 'COMPLAINT',
      },
    ]);
    expect((await getLots(agent, f.deps))[0]).toMatchObject({ lot: '2406A', openFindings: 1 });
  });

  it('is empty with no complaints, or for a project that is not protected', async () => {
    const f = await setup(['CORV-1']);
    expect(await getLots(agent, f.deps)).toEqual([]);
    expect(await getLots({ projectKey: 'OTHER', accountId: 'a' }, f.deps)).toEqual([]);
  });
});
