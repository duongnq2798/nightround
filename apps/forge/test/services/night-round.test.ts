import type { LlmRequest } from '@nightround/screening';
import { describe, expect, it } from 'vitest';
import { contentHash, issueSegments } from '../../src/domain/content';
import { JOB_BUDGET_MS, SCAN_BATCH, STALE_SCAN_MS } from '../../src/domain/night-round';
import type { ScanIssue } from '../../src/ports';
import { UserError } from '../../src/services/errors';
import { markScanPartial, runScanJob, startScan } from '../../src/services/night-round';
import { record, snapshot, triageResult } from '../factories';
import { fakeDeps, reply } from '../fakes';

const ctx = { projectKey: 'CORV', accountId: 'acc-admin' };
const FLAGGED = 'My patch falls off after one day.';
const QUIET = 'No leaks or alarms so far, everything works.';
const FLAGGED_KEYS = ['CORV-10', 'CORV-55', 'CORV-100'];

const issueOf = (n: number, text: string): ScanIssue => ({
  ...snapshot({
    key: `CORV-${n}`,
    projectKey: 'CORV',
    summary: `${text} ref ${n}`,
    description: '',
    status: { name: 'Resolved', category: 'done' },
  }),
  resolved: '2026-11-01',
});

/** Answers by content, so the order the requests run in does not matter. */
function answerByContent(f: ReturnType<typeof fakeDeps>) {
  const original = f.llm.create.bind(f.llm);
  f.llm.create = async () => {
    const llm = await original();
    llm.complete = async (request: LlmRequest) => {
      llm.requests.push(request);
      llm.calls += 1;
      llm.inputTokens += 100;
      llm.outputTokens += 50;
      if (request.user.includes('falls off')) {
        return reply({
          assessment: 'possible',
          categories: ['durability'],
          evidence: [{ quote: 'falls off after one day', source: 'summary' }],
        });
      }
      if (request.user.includes('everything works')) {
        return reply({
          assessment: 'possible',
          categories: ['performance'],
          evidence: [{ quote: 'No leaks or alarms so far', source: 'summary' }],
        });
      }
      return reply();
    };
    return llm;
  };
}

/**
 * 120 closed requests: 3 the rules flag, 1 quiet one that a fast rules-only record sends to the
 * LLM, and 1 a reviewer already decided.
 */
async function project120() {
  const f = fakeDeps();
  f.settings.value.protectedProjects = ['CORV'];
  answerByContent(f);
  f.search.issues = Array.from({ length: 120 }, (_, i) => {
    const n = i + 1;
    if (FLAGGED_KEYS.includes(`CORV-${n}`)) return issueOf(n, FLAGGED);
    if (n === 30) return issueOf(n, QUIET);
    return issueOf(n, 'How do I change the language?');
  });
  await f.determinations.insert(record({ issueKey: 'CORV-5', path: 'reviewer' }), 'h1');
  await f.determinations.insert(
    record({ id: 'rec-x', issueKey: 'CORV-30', path: 'fast', triageMode: 'rules-only' }),
    'h2',
  );
  return f;
}

type Fixture = Awaited<ReturnType<typeof project120>>;

async function runAll(f: Fixture) {
  const scan = await startScan(ctx, { windowDays: 90 }, f.deps);
  const outcome = await runScanJob({ scanId: scan.id, part: 0 }, f.deps);
  return { scan, outcome };
}

describe('runScanJob', () => {
  it('counts every request, evaluates the decided one and files the flagged ones', async () => {
    const f = await project120();
    const { scan, outcome } = await runAll(f);
    expect(outcome).toMatchObject({ status: 'done', reviewed: 120 });
    const row = await f.scans.get(scan.id);
    expect(row).toMatchObject({
      total: 120,
      reviewed: 120,
      evaluated: 1,
      candidates: 4,
      cursor: 120,
      status: 'done',
      capped: false,
    });
    expect(row?.finishedAt).not.toBeNull();
    const found = await f.findings.list(scan.id);
    expect(found.map((r) => r.issueKey).sort()).toEqual([...FLAGGED_KEYS, 'CORV-30'].sort());
    expect(found.find((r) => r.issueKey === 'CORV-30')?.mode).toBe('hybrid');
    expect(found.every((r) => r.status === 'open' && r.closedBy === 'acc-closer')).toBe(true);
    expect(row?.llmCalls).toBe(4);
    expect(await f.usage.callsOn('2026-11-30')).toBe(4);
    expect(f.search.jqls[0]).toContain('project = "CORV"');
    const counts = await f.health.countsSince('2026-11-30');
    expect(counts.find((r) => r.metric === 'triage.night-round')?.n).toBe(119);
    // One Health write per batch, not one per request.
    expect(f.health.writes).toBe(Math.ceil(120 / SCAN_BATCH));
  });

  it('caps a scan at 500 requests', async () => {
    const f = fakeDeps();
    f.settings.value.protectedProjects = ['CORV'];
    f.search.issues = Array.from({ length: 501 }, (_, i) => issueOf(i + 1, 'How do I change it?'));
    const scan = await startScan(ctx, { windowDays: 90 }, f.deps);
    await runScanJob({ scanId: scan.id, part: 0 }, f.deps, 0);
    const first = await f.scans.get(scan.id);
    expect(first).toMatchObject({ total: 500, capped: true });
  });

  it('resumes from the cursor and never files a request twice', async () => {
    const whole = await project120();
    const { scan: wholeScan } = await runAll(whole);
    const expected = (await whole.findings.list(wholeScan.id)).length;

    const f = await project120();
    const scan = await startScan(ctx, { windowDays: 90 }, f.deps);
    const long = f.time.now.getTime() - JOB_BUDGET_MS - 1;
    const first = await runScanJob({ scanId: scan.id, part: 0 }, f.deps, long);
    expect(first).toMatchObject({ status: 'continued', reviewed: 50 });
    expect(f.queue.scans.at(-1)).toEqual({ scanId: scan.id, part: 1 });
    expect((await f.scans.get(scan.id))?.cursor).toBe(50);
    const second = await runScanJob({ scanId: scan.id, part: 1 }, f.deps, long);
    expect(second).toMatchObject({ status: 'continued', reviewed: 100 });
    const last = await runScanJob({ scanId: scan.id, part: 2 }, f.deps);
    expect(last).toMatchObject({ status: 'done', reviewed: 120 });
    expect((await f.findings.list(scan.id)).length).toBe(expected);
    expect(await f.scans.get(scan.id)).toMatchObject({ reviewed: 120, candidates: expected });

    // A batch that runs again after a crash, with the cursor put back by hand.
    await f.scans.update(scan.id, { status: 'running', cursor: 50, reviewed: 50 });
    await runScanJob({ scanId: scan.id, part: 3 }, f.deps);
    expect((await f.findings.list(scan.id)).length).toBe(expected);
    expect((await f.scans.get(scan.id))?.candidates).toBe(expected);
  });

  it('skips a missing scan and one that is not running', async () => {
    const f = await project120();
    expect(await runScanJob({ scanId: 'nope', part: 0 }, f.deps)).toEqual({
      status: 'skipped',
      reason: 'not-found',
    });
    const { scan } = await runAll(f);
    expect(await runScanJob({ scanId: scan.id, part: 1 }, f.deps)).toEqual({
      status: 'skipped',
      reason: 'not-running',
    });
  });

  it('stops calling the LLM at the daily cap and files the rest from the rules', async () => {
    const f = await project120();
    const cap = f.settings.value.dailyLlmCap;
    await f.usage.add('2026-11-30', { calls: cap - 1, inputTokens: 0, outputTokens: 0 });
    const { scan } = await runAll(f);
    expect(f.llm.calls).toBe(1);
    const found = await f.findings.list(scan.id);
    const flagged = found.filter((r) => FLAGGED_KEYS.includes(r.issueKey));
    expect(flagged).toHaveLength(3);
    expect(flagged.filter((r) => r.mode === 'rules-only')).toHaveLength(2);
    expect(await f.usage.callsOn('2026-11-30')).toBe(cap);
    const metrics = (await f.health.countsSince('2026-11-30')).map((r) => r.metric);
    expect(metrics).toContain('triage.night-round.fallback.cap');
    expect(metrics).not.toContain('triage.night-round.fallback.llm-error');
  });

  it('does not call the LLM when the kill switch is off', async () => {
    const f = await project120();
    f.llm.flagValue = 'false';
    const { scan } = await runAll(f);
    expect(f.llm.created).toHaveLength(0);
    expect((await f.findings.list(scan.id)).map((r) => r.issueKey).sort()).toEqual(
      [...FLAGGED_KEYS].sort(),
    );
    expect((await f.health.countsSince('2026-11-30')).map((r) => r.metric)).toContain(
      'triage.night-round.fallback.kill-switch',
    );
  });

  it('reuses the cache: a second scan makes no LLM call', async () => {
    const f = await project120();
    await runAll(f);
    expect(f.llm.calls).toBe(4);
    const flaggedIssue = f.search.issues.find((i) => i.key === 'CORV-10') as ScanIssue;
    const hash = contentHash(issueSegments(flaggedIssue));
    expect(f.triageCache.rows.has(`${hash}:when-flagged`)).toBe(true);
    expect(f.triageCache.rows.has(`${hash}:always`)).toBe(true);
    const second = await runAll(f);
    expect(f.llm.calls).toBe(4);
    expect(await f.scans.get(second.scan.id)).toMatchObject({ llmCalls: 0, candidates: 4 });
  });

  it("F13-1: a finding from a cached row carries this request's quote times", async () => {
    const f = fakeDeps();
    f.settings.value.protectedProjects = ['CORV'];
    answerByContent(f);
    const issue = { ...issueOf(1, FLAGGED), created: '2026-10-20T08:00:00.000+0000' };
    f.search.issues = [issue];
    await f.triageCache.put(
      contentHash(issueSegments(issue)),
      'when-flagged',
      triageResult({
        evidence: [{ quote: 'falls off', source: 'summary', at: '2026-01-05T00:00:00.000+0000' }],
      }),
    );
    const { scan } = await runAll(f);
    expect(f.llm.calls).toBe(0);
    const [finding] = await f.findings.list(scan.id);
    expect(finding?.evidence[0]?.at).toBe('2026-10-20T08:00:00.000+0000');
  });

  it('holds a harm-only request the model called unlikely, apart from the complaint', async () => {
    const f = fakeDeps();
    f.settings.value.protectedProjects = ['CORV'];
    answerByContent(f);
    f.search.issues = [
      issueOf(1, 'He went to the emergency room after the fall.'),
      issueOf(2, FLAGGED),
    ];
    const { scan } = await runAll(f);
    expect(await f.scans.get(scan.id)).toMatchObject({ candidates: 2, held: 1, status: 'done' });
    const filed = await f.findings.list(scan.id);
    expect(filed.map((r) => [r.issueKey, r.held])).toEqual([
      ['CORV-1', true],
      ['CORV-2', false],
    ]);
    expect(f.realtime.published.at(-1)).toMatchObject({ status: 'done', held: 1 });
  });

  it('publishes counts and the scan id only, at least every ten requests', async () => {
    const f = await project120();
    const { scan } = await runAll(f);
    expect(f.realtime.published.length).toBeGreaterThanOrEqual(Math.ceil(120 / 10));
    for (const payload of f.realtime.published) {
      expect(Object.keys(payload).sort()).toEqual(
        [
          'candidates',
          'evaluated',
          'held',
          'reviewed',
          'scanId',
          'seq',
          'skipped',
          'status',
          'total',
        ].sort(),
      );
      expect(payload.scanId).toBe(scan.id);
    }
    expect(f.realtime.published.at(-1)).toMatchObject({ status: 'done', reviewed: 120 });
  });

  it('keeps going when a progress event cannot be published', async () => {
    const f = await project120();
    f.realtime.fail = true;
    const { outcome } = await runAll(f);
    expect(outcome.status).toBe('done');
    expect(f.log.lines.some((l) => l.message === 'scan progress not published')).toBe(true);
  });

  it('makes one client when the first requests all need the LLM, and counts every call', async () => {
    const f = await project120();
    f.search.issues = Array.from({ length: 8 }, (_, i) => issueOf(i + 1, FLAGGED));
    const { scan } = await runAll(f);
    expect(f.llm.created).toHaveLength(1);
    // CORV-5 already has a reviewer decision, so 7 of the 8 reach the LLM.
    expect(f.llm.calls).toBe(7);
    expect(await f.usage.callsOn('2026-11-30')).toBe(7);
    expect((await f.scans.get(scan.id))?.llmCalls).toBe(7);
  });

  it('counts the calls of a batch that throws, and a rerun matches an uninterrupted scan', async () => {
    const whole = await project120();
    const { scan: wholeScan } = await runAll(whole);
    const wholeRow = await whole.scans.get(wholeScan.id);

    const f = await project120();
    const closer = f.search.closer.bind(f.search);
    let thrown = false;
    f.search.closer = async (key) => {
      if (key === 'CORV-55' && !thrown) {
        thrown = true;
        throw new Error('Jira read failed');
      }
      return closer(key);
    };
    const scan = await startScan(ctx, { windowDays: 90 }, f.deps);
    await expect(runScanJob({ scanId: scan.id, part: 0 }, f.deps)).rejects.toThrow(
      'Jira read failed',
    );
    const mid = await f.scans.get(scan.id);
    expect(mid).toMatchObject({ status: 'running', cursor: 50, reviewed: 50 });
    expect(f.llm.calls).toBeGreaterThan(0);
    expect(await f.usage.callsOn('2026-11-30')).toBe(f.llm.calls);
    expect(mid?.llmCalls).toBe(f.llm.calls);

    await runScanJob({ scanId: scan.id, part: 0 }, f.deps);
    const row = await f.scans.get(scan.id);
    expect(row).toMatchObject({
      status: 'done',
      reviewed: wholeRow?.reviewed,
      evaluated: wholeRow?.evaluated,
      candidates: wholeRow?.candidates,
      llmCalls: wholeRow?.llmCalls,
    });
    expect(f.llm.calls).toBe(whole.llm.calls);
    expect(await f.usage.callsOn('2026-11-30')).toBe(f.llm.calls);
    expect((await f.findings.list(scan.id)).map((r) => r.issueKey)).toEqual(
      (await whole.findings.list(wholeScan.id)).map((r) => r.issueKey),
    );
  });

  it('counts a request the batch could not read as skipped, never as reviewed (R16)', async () => {
    const f = await project120();
    const read = f.search.readBatch.bind(f.search);
    f.search.readBatch = async (ids) => (await read(ids)).filter((i) => i.key !== 'CORV-10');
    const { scan, outcome } = await runAll(f);
    expect(outcome).toMatchObject({ status: 'done', reviewed: 119 });
    expect(await f.scans.get(scan.id)).toMatchObject({
      status: 'done',
      cursor: 120,
      reviewed: 119,
      skipped: 1,
    });
    expect((await f.findings.list(scan.id)).map((r) => r.issueKey)).not.toContain('CORV-10');
    expect(f.realtime.published.at(-1)).toMatchObject({
      status: 'done',
      reviewed: 119,
      skipped: 1,
    });
    expect(f.log.lines.filter((l) => l.message === 'request not read')).toEqual([
      {
        level: 'warn',
        message: 'request not read',
        data: { scanId: scan.id, issueKey: 'CORV-10' },
      },
    ]);
  });

  it('counts a skipped request once when its batch runs twice', async () => {
    const f = await project120();
    const read = f.search.readBatch.bind(f.search);
    f.search.readBatch = async (ids) => (await read(ids)).filter((i) => i.key !== 'CORV-60');
    const closer = f.search.closer.bind(f.search);
    let thrown = false;
    f.search.closer = async (key) => {
      if (key === 'CORV-55' && !thrown) {
        thrown = true;
        throw new Error('Jira read failed');
      }
      return closer(key);
    };
    const scan = await startScan(ctx, { windowDays: 90 }, f.deps);
    await expect(runScanJob({ scanId: scan.id, part: 0 }, f.deps)).rejects.toThrow(
      'Jira read failed',
    );
    expect(await f.scans.get(scan.id)).toMatchObject({ cursor: 50, reviewed: 50, skipped: 0 });
    await runScanJob({ scanId: scan.id, part: 0 }, f.deps);
    expect(await f.scans.get(scan.id)).toMatchObject({
      status: 'done',
      cursor: 120,
      reviewed: 119,
      skipped: 1,
    });
  });

  it('stores the content hash the round read with each finding (R15)', async () => {
    const f = await project120();
    const { scan } = await runAll(f);
    const flagged = f.search.issues.find((i) => i.key === 'CORV-10') as ScanIssue;
    const row = (await f.findings.list(scan.id)).find((r) => r.issueKey === 'CORV-10');
    expect(row).toMatchObject({
      contentHash: contentHash(issueSegments(flagged)),
      carriedFrom: null,
    });
  });

  it('logs keys and counts, never ticket text', async () => {
    const f = await project120();
    await runAll(f);
    expect(JSON.stringify(f.log.lines)).not.toContain('falls off');
  });
});

describe('runScanJob carries dismissals of unchanged requests (R15, Review Focus 5)', () => {
  const handled = (status: 'dismissed' | 'reopened') => ({
    status,
    actor: 'acc-reviewer',
    reason: status === 'dismissed' ? 'Asked about a spare patch, no defect' : null,
    at: '2026-11-30T09:00:00.000Z',
  });

  it('carries an unchanged dismissal, and reopens changed, Plan 4 and reopened ones', async () => {
    const f = await project120();
    const first = (await runAll(f)).scan;
    await f.findings.setStatus(first.id, 'CORV-10', handled('dismissed'));
    await f.findings.setStatus(first.id, 'CORV-55', handled('dismissed'));
    await f.findings.setStatus(first.id, 'CORV-100', handled('dismissed'));
    await f.findings.setStatus(first.id, 'CORV-30', handled('reopened'));
    // CORV-55's text changes after the dismissal; it is still flagged.
    const changed = f.search.issues.find((i) => i.key === 'CORV-55') as ScanIssue;
    changed.summary = `${FLAGGED} It fell off again this morning.`;
    // CORV-100 stands for a Plan 4 row: dismissed, but no hash was stored.
    const plan4 = f.findings.rows.find((r) => r.scanId === first.id && r.issueKey === 'CORV-100');
    if (plan4) plan4.contentHash = null;

    const second = (await runAll(f)).scan;
    const rows = new Map((await f.findings.list(second.id)).map((r) => [r.issueKey, r]));
    expect(rows.get('CORV-10')).toMatchObject({
      status: 'dismissed',
      actor: 'acc-reviewer',
      reason: 'Asked about a spare patch, no defect',
      updatedAt: '2026-11-30T09:00:00.000Z',
      carriedFrom: first.seq,
    });
    for (const key of ['CORV-55', 'CORV-100', 'CORV-30']) {
      expect(rows.get(key), key).toMatchObject({ status: 'open', actor: null, carriedFrom: null });
    }
    expect(f.log.lines.filter((l) => l.message === 'dismissal carried')).toEqual([
      {
        level: 'info',
        message: 'dismissal carried',
        data: { scanId: second.id, issueKey: 'CORV-10', carriedFrom: first.seq },
      },
    ]);

    // A third round carries it again, still naming the first round.
    const third = (await runAll(f)).scan;
    const again = (await f.findings.list(third.id)).find((r) => r.issueKey === 'CORV-10');
    expect(again).toMatchObject({ status: 'dismissed', carriedFrom: first.seq });
  });
});

describe('startScan', () => {
  const setup = () => {
    const f = fakeDeps();
    f.settings.value.protectedProjects = ['CORV'];
    return f;
  };

  it('creates a running scan, counts it for the day and queues part 0', async () => {
    const f = setup();
    const scan = await startScan(ctx, { windowDays: 30 }, f.deps);
    expect(scan).toMatchObject({
      status: 'running',
      cursor: 0,
      issueIds: null,
      windowDays: 30,
      startedBy: 'acc-admin',
    });
    expect(await f.usage.scansOn('2026-11-30')).toBe(1);
    expect(f.queue.scans).toEqual([{ scanId: scan.id, part: 0 }]);
  });

  it('refuses an unprotected project and a bad window', async () => {
    const f = setup();
    const other = { ...ctx, projectKey: 'NRT' };
    await expect(startScan(other, { windowDays: 90 }, f.deps)).rejects.toThrow(UserError);
    await expect(startScan(ctx, { windowDays: 45 }, f.deps)).rejects.toThrow(UserError);
    await expect(startScan(ctx, {}, f.deps)).rejects.toThrow(UserError);
  });

  it('refuses a fourth scan in a UTC day', async () => {
    const f = setup();
    for (let i = 0; i < 3; i++) await f.usage.addScan('2026-11-30');
    await expect(startScan(ctx, { windowDays: 90 }, f.deps)).rejects.toThrow(
      'Three night rounds ran today. The next one can start tomorrow (UTC).',
    );
  });

  it('refuses while a scan is running, but not when it is stale', async () => {
    const f = setup();
    await startScan(ctx, { windowDays: 90 }, f.deps);
    await expect(startScan(ctx, { windowDays: 90 }, f.deps)).rejects.toThrow(
      'A night round is already running in this project.',
    );
    f.time.tick(STALE_SCAN_MS + 1);
    const next = await startScan(ctx, { windowDays: 90 }, f.deps);
    expect(next.seq).toBe(2);
  });

  it('marks the scan failed when the queue push fails', async () => {
    const f = setup();
    f.queue.pushScan = async () => {
      throw new Error('queue down');
    };
    await expect(startScan(ctx, { windowDays: 90 }, f.deps)).rejects.toThrow('queue down');
    const row = [...f.scans.rows.values()][0];
    expect(row).toMatchObject({ status: 'failed', error: 'queue down' });
  });
});

describe('markScanPartial', () => {
  it('sets the scan partial with the error cut to 300 characters', async () => {
    const f = await project120();
    const scan = await startScan(ctx, { windowDays: 90 }, f.deps);
    await markScanPartial(scan.id, new Error('x'.repeat(500)), f.deps);
    const row = await f.scans.get(scan.id);
    expect(row?.status).toBe('partial');
    expect(row?.error).toHaveLength(300);
    expect(row?.finishedAt).not.toBeNull();
  });
});
