import { hashRecord } from '@nightround/contract/hash';
import { describe, expect, it } from 'vitest';
import { contentHash, issueSegments } from '../../src/domain/content';
import { REVIEWER_REQUIRED } from '../../src/domain/copy';
import {
  getPanelState,
  PENDING_WINDOW_MS,
  requestRetriage,
  submitDetermination,
} from '../../src/services/panel';
import { runTriageJob } from '../../src/services/triage-job';
import { snapshot, triageProperty } from '../factories';
import { fakeDeps } from '../fakes';

const agent = { issueKey: 'NRT-1', accountId: 'acc-agent' };
const reviewer = { issueKey: 'NRT-1', accountId: 'acc-reviewer' };
const current = () => contentHash(issueSegments(snapshot()));

/** Marks NRT-1's triage property as the one Nightround wrote (its hash in the app's storage). */
function markTriage(f: ReturnType<typeof fakeDeps>) {
  f.marks.triage.set('NRT-1', hashRecord(f.issues.issues.get('NRT-1')?.properties.triage));
}

function withTriage(overrides = {}) {
  const f = fakeDeps();
  const triage = triageProperty({ contentHash: current(), ...overrides });
  f.issues.add(snapshot({ properties: { triage, determination: null, seed: null } }));
  markTriage(f);
  return f;
}

const seed = { schemaVersion: 1, id: 's', historical: true };

const complaint = {
  path: 'reviewer',
  outcome: 'COMPLAINT',
  allegationQuote: 'alarm went off three times',
  categories: ['performance'],
  ae: { death: 'NO', seriousInjury: 'UNKNOWN', malfunction: 'YES' },
  dayZero: '2026-11-28',
  dayZeroSource: 'Mentioned in comment 10023',
};

describe('getPanelState', () => {
  it('reads as the app and agrees with the consumer on the content hash (Review Focus 1)', async () => {
    const f = fakeDeps();
    f.issues.add(snapshot());
    await runTriageJob(
      { issueKey: 'NRT-1', reason: 'created', requestedAt: 0, requestedBy: null },
      f.deps,
    );
    const state = await getPanelState(agent, f.deps);
    expect(state.triageCurrent).toBe(true);
    expect(f.queue.triage).toHaveLength(0);
    expect(f.issues.reads.every((r) => r.as === 'app')).toBe(true);
  });

  it('hides the fast path on a stale triage and queues one job per two minutes (Review Focus 2)', async () => {
    const f = withTriage({ contentHash: 'c'.repeat(64) });
    const first = await getPanelState(agent, f.deps);
    expect(first).toMatchObject({ triageCurrent: false, pending: true });
    expect(first.fastPath.eligible).toBe(false);
    await getPanelState(agent, f.deps);
    expect(f.queue.triage.map((j) => j.reason)).toEqual(['stale']);
    f.time.tick(PENDING_WINDOW_MS + 1000);
    await getPanelState(agent, f.deps);
    expect(f.queue.triage).toHaveLength(2);
  });

  // Task 12 Step 2b: the live panel missed its load budget with six reads run one after another.
  it('runs the reads that do not need the issue beside the issue read', async () => {
    const f = withTriage();
    const started: string[] = [];
    let open!: () => void;
    const gate = new Promise<void>((done) => {
      open = done;
    });
    const hold =
      <A extends unknown[], R>(name: string, run: (...args: A) => Promise<R>) =>
      async (...args: A): Promise<R> => {
        started.push(name);
        await gate;
        return run(...args);
      };
    f.issues.read = hold('issue', f.issues.read.bind(f.issues));
    f.settings.settings = hold('settings', f.settings.settings.bind(f.settings));
    f.settings.gates = hold('gates', f.settings.gates.bind(f.settings));
    f.usage.callsOn = hold('usage', f.usage.callsOn.bind(f.usage));
    const state = getPanelState(agent, f.deps);
    await new Promise((done) => setTimeout(done, 0));
    expect([...started].sort()).toEqual(['gates', 'issue', 'settings', 'usage']);
    open();
    await expect(state).resolves.toMatchObject({ protectedProject: true, triageCurrent: true });
  });

  it('reads the pending marker and the latest record together', async () => {
    const f = withTriage();
    const started: string[] = [];
    let open!: () => void;
    const gate = new Promise<void>((done) => {
      open = done;
    });
    const hold =
      <A extends unknown[], R>(name: string, run: (...args: A) => Promise<R>) =>
      async (...args: A): Promise<R> => {
        started.push(name);
        await gate;
        return run(...args);
      };
    f.pending.get = hold('pending', f.pending.get.bind(f.pending));
    f.determinations.latestFor = hold('latest', f.determinations.latestFor.bind(f.determinations));
    const state = getPanelState(agent, f.deps);
    await new Promise((done) => setTimeout(done, 0));
    expect([...started].sort()).toEqual(['latest', 'pending']);
    open();
    await expect(state).resolves.toMatchObject({ determination: null, mirror: 'none' });
  });

  // Task 12 Step 2b, second pass: on a request with a determination, the pending marker and the
  // latest record waited for the issue read, and the reviewer's name waited for both.
  it("starts the pending marker, the latest record and the reviewer's name beside the issue read", async () => {
    const f = withTriage({ verdict: 'possible' });
    f.issues.names.set('acc-reviewer', 'Reviewer One');
    await submitDetermination(reviewer, complaint, f.deps);
    const started: string[] = [];
    let open!: () => void;
    const gate = new Promise<void>((done) => {
      open = done;
    });
    const note =
      <A extends unknown[], R>(name: string, run: (...args: A) => Promise<R>, held = false) =>
      async (...args: A): Promise<R> => {
        started.push(name);
        if (held) await gate;
        return run(...args);
      };
    f.issues.read = note('issue', f.issues.read.bind(f.issues), true);
    f.pending.get = note('pending', f.pending.get.bind(f.pending));
    f.determinations.latestFor = note('latest', f.determinations.latestFor.bind(f.determinations));
    f.issues.displayName = note('name', f.issues.displayName.bind(f.issues));
    const state = getPanelState(agent, f.deps);
    await new Promise((done) => setTimeout(done, 0));
    expect([...started].sort()).toEqual(['issue', 'latest', 'name', 'pending']);
    open();
    await expect(state).resolves.toMatchObject({
      mirror: 'ok',
      determination: { outcome: 'COMPLAINT', decidedByName: 'Reviewer One' },
    });
  });

  it("reads the marker and the record again by the issue's own key when the panel's key is old", async () => {
    const f = withTriage({ verdict: 'possible' });
    await submitDetermination(reviewer, complaint, f.deps);
    // The request moved after the page loaded: the panel still sends its old key.
    const read = f.issues.read.bind(f.issues);
    f.issues.read = async (key, as) => read(key === 'OLD-7' ? 'NRT-1' : key, as);
    const asked: string[] = [];
    const latestFor = f.determinations.latestFor.bind(f.determinations);
    f.determinations.latestFor = async (key) => {
      asked.push(key);
      return latestFor(key);
    };
    const state = await getPanelState({ ...agent, issueKey: 'OLD-7' }, f.deps);
    expect(asked).toEqual(['OLD-7', 'NRT-1']);
    expect(state).toMatchObject({
      issueKey: 'NRT-1',
      mirror: 'ok',
      determination: { outcome: 'COMPLAINT' },
    });
  });

  it('offers the fast path on a current, unlikely, harmless triage', async () => {
    const state = await getPanelState(agent, withTriage().deps);
    expect(state.fastPath).toEqual({ eligible: true, reason: '' });
    expect(state).toMatchObject({ protectedProject: true, canReview: false, mirror: 'none' });
    expect(state.llm).toEqual({ enabled: true, usedToday: 0, cap: 300 });
  });

  // Task 12 Step 9: a property that no record backs (forged, or copied from another request).
  it('shows a forged property as a mismatch, with a fast-path line that agrees', async () => {
    const f = fakeDeps();
    f.issues.add(
      snapshot({
        properties: {
          triage: triageProperty({ contentHash: current() }),
          determination: {
            schemaVersion: 1,
            outcome: 'NOT_COMPLAINT',
            path: 'reviewer',
            decidedBy: 'forged-test',
            decidedAt: '2026-11-30T00:00:00.000Z',
            recordId: 'forged-0001',
            hash: '0'.repeat(64),
          },
          seed: null,
        },
      }),
    );
    markTriage(f);
    const state = await getPanelState(agent, f.deps);
    expect(state).toMatchObject({ mirror: 'no-record', determination: null });
    expect(state.fastPath).toEqual({
      eligible: false,
      reason: 'The stored determination is not one Nightround made. A reviewer must decide.',
    });
    await expect(submitDetermination(agent, { path: 'fast' }, f.deps)).rejects.toThrow(
      /not one Nightround made/,
    );
  });

  it('prefills the form from the triage and suggests an earlier day 0', async () => {
    const f = fakeDeps();
    f.issues.add(
      snapshot({
        description: 'It started on 14 November 2026, the alarm went off three times.',
        properties: {
          triage: triageProperty({
            verdict: 'possible',
            ae: null,
            categories: ['performance'],
            evidence: [{ quote: 'the alarm went off three times', source: 'description' }],
          }),
          determination: null,
          seed: null,
        },
      }),
    );
    markTriage(f);
    const { form } = await getPanelState(reviewer, f.deps);
    expect(form).toMatchObject({
      allegationQuote: 'the alarm went off three times',
      categories: ['performance'],
      ae: { death: 'UNKNOWN', seriousInjury: 'UNKNOWN', malfunction: 'UNKNOWN' },
      dayZero: '2026-11-30',
      dayZeroSource: 'Ticket created',
      suggestedDayZero: { date: '2026-11-14', source: 'Mentioned in the description' },
    });
  });

  // Final review I2: anyone who can edit a request can write its triage property.
  it('does not trust a triage property Nightround did not write, and queues a new triage', async () => {
    const f = withTriage();
    f.marks.triage.clear();
    const state = await getPanelState(agent, f.deps);
    expect(state).toMatchObject({ triage: null, triageCurrent: false, pending: true });
    expect(state.fastPath).toEqual({ eligible: false, reason: 'Waiting for triage.' });
    expect(f.queue.triage.map((j) => j.reason)).toEqual(['stale']);
  });

  // Final review C1: a seed property counts only when Nightround marked the request itself.
  it('queues a triage on a request whose seed property Nightround never marked', async () => {
    const forged = fakeDeps();
    forged.issues.add(snapshot({ properties: { triage: null, determination: null, seed } }));
    await getPanelState(agent, forged.deps);
    expect(forged.queue.triage).toHaveLength(1);
    const marked = fakeDeps();
    marked.issues.add(snapshot({ properties: { triage: null, determination: null, seed } }));
    await marked.marks.markSeed('NRT-1');
    await getPanelState(agent, marked.deps);
    expect(marked.queue.triage).toHaveLength(0);
  });

  it('queues nothing outside protected projects and reports the gate state', async () => {
    const f = withTriage({ contentHash: 'c'.repeat(64) });
    f.settings.value.protectedProjects = [];
    const state = await getPanelState(agent, f.deps);
    expect(state.protectedProject).toBe(false);
    expect(f.queue.triage).toHaveLength(0);
    expect(state.gateActive).toBeNull();
    f.settings.gateRecords.NRT = {
      state: 'partly-gated',
      notGatedIssueTypeIds: ['10001'],
      checkedAt: '2026-11-30T03:00:00.000Z',
    };
    expect((await getPanelState(agent, f.deps)).gateActive).toBe(false);
  });
});

describe('submitDetermination', () => {
  it('records a fast-path NOT_COMPLAINT as the user, mirrored in the property', async () => {
    const f = withTriage({ mode: 'rules-only', model: null });
    const state = await submitDetermination(agent, { path: 'fast' }, f.deps);
    expect(state.mirror).toBe('ok');
    expect(state.determination).toMatchObject({
      outcome: 'NOT_COMPLAINT',
      path: 'fast',
      decidedBy: 'acc-agent',
      triageMode: 'rules-only',
    });
    expect(f.determinations.rows).toHaveLength(1);
    expect(f.issues.determinationWrites[0]?.value.recordId).toBe('rec-1');
  });

  it('refuses the fast path on a stale triage and after a determination exists', async () => {
    const stale = withTriage({ contentHash: 'c'.repeat(64) });
    await expect(submitDetermination(agent, { path: 'fast' }, stale.deps)).rejects.toThrow(
      /out of date/,
    );
    const f = withTriage();
    await submitDetermination(agent, { path: 'fast' }, f.deps);
    await expect(submitDetermination(agent, { path: 'fast' }, f.deps)).rejects.toThrow(
      /A determination exists/,
    );
  });

  it('refuses the fast path on a triage property Nightround did not write', async () => {
    const f = withTriage();
    f.marks.triage.clear();
    await expect(submitDetermination(agent, { path: 'fast' }, f.deps)).rejects.toThrow(
      /Waiting for triage/,
    );
    expect(f.determinations.rows).toHaveLength(0);
  });

  it('lets only reviewers submit the full form', async () => {
    const f = withTriage({ verdict: 'possible' });
    await expect(submitDetermination(agent, complaint, f.deps)).rejects.toThrow(REVIEWER_REQUIRED);
    const state = await submitDetermination(reviewer, complaint, f.deps);
    expect(state.determination).toMatchObject({ outcome: 'COMPLAINT', reportabilityFlag: true });
  });

  it('records a revision that supersedes the previous record', async () => {
    const f = withTriage({ verdict: 'possible' });
    await submitDetermination(reviewer, complaint, f.deps);
    f.time.tick(60_000);
    const revised = {
      ...complaint,
      outcome: 'NOT_COMPLAINT',
      rationale: 'Asked about setup only.',
    };
    const state = await submitDetermination(reviewer, revised, f.deps);
    expect(f.determinations.rows[1]?.record.supersedesId).toBe('rec-1');
    expect(state).toMatchObject({ mirror: 'ok', determination: { recordId: 'rec-2' } });
  });

  it('returns the schema message for an incomplete form', async () => {
    const f = withTriage({ verdict: 'possible' });
    await expect(
      submitDetermination(reviewer, { ...complaint, categories: [] }, f.deps),
    ).rejects.toThrow('Pick at least one deficiency category.');
  });

  it('keeps the record and says so when the property cannot be written', async () => {
    const f = withTriage();
    f.issues.failDetermination = true;
    await expect(submitDetermination(agent, { path: 'fast' }, f.deps)).rejects.toThrow(
      /could not write it to the request/,
    );
    expect(f.determinations.rows).toHaveLength(1);
    f.issues.failDetermination = false;
    expect((await getPanelState(agent, f.deps)).mirror).toBe('no-property');
  });
});

describe('requestRetriage', () => {
  it('queues a rerun with the requester, once per two minutes', async () => {
    const f = withTriage();
    const state = await requestRetriage(agent, f.deps);
    expect(state.pending).toBe(true);
    expect(f.queue.triage[0]).toMatchObject({ reason: 'rerun', requestedBy: 'acc-agent' });
    await expect(requestRetriage(agent, f.deps)).rejects.toThrow(/already running/);
  });
});

describe('the lot index and the lot line', () => {
  const udi = { issuer: 'GS1' as const, di: '00850000000012', lot: '2406A', valid: true };
  const withLots = () => withTriage({ verdict: 'possible', lots: ['X9'], udis: [udi] });
  const notComplaint = {
    ...complaint,
    outcome: 'NOT_COMPLAINT',
    categories: [],
    allegationQuote: undefined,
    rationale: 'A how-to question.',
  };

  it('writes the lots of a COMPLAINT to the complaint index', async () => {
    const f = withLots();
    await submitDetermination(reviewer, complaint, f.deps);
    expect(
      f.lotIndex.rows.map((r) => [r.issueKey, r.lot, r.udiDi, r.receivedAt, r.outcome]),
    ).toEqual([
      ['NRT-1', '2406A', '00850000000012', '2026-11-28', 'COMPLAINT'],
      ['NRT-1', 'X9', null, '2026-11-28', 'COMPLAINT'],
    ]);
  });

  it('replaces the rows when a revision turns it into NOT_COMPLAINT', async () => {
    const f = withLots();
    await submitDetermination(reviewer, complaint, f.deps);
    f.time.tick(1000);
    await submitDetermination(reviewer, notComplaint, f.deps);
    expect(f.lotIndex.rows.map((r) => r.outcome)).toEqual(['NOT_COMPLAINT', 'NOT_COMPLAINT']);
    expect(await f.lotIndex.complaintsSince('2026-01-01')).toEqual([]);
  });

  it('writes no rows for a request whose triage names no lots', async () => {
    const f = withTriage({ verdict: 'possible' });
    await submitDetermination(reviewer, complaint, f.deps);
    expect(f.lotIndex.rows).toEqual([]);
  });

  it('still returns the state, and logs it, when the index cannot be written', async () => {
    const f = withLots();
    f.lotIndex.replace = async () => {
      throw new Error('SQL down');
    };
    const state = await submitDetermination(reviewer, complaint, f.deps);
    expect(state.determination).toMatchObject({ outcome: 'COMPLAINT' });
    expect(f.determinations.rows).toHaveLength(1);
    expect(f.log.lines.some((l) => l.message === 'lot index not written')).toBe(true);
    expect(f.issues.determinationWrites).toHaveLength(1);
  });

  it('carries the lots of the triage with their complaint counts', async () => {
    const f = withLots();
    await f.lotIndex.replace('NRT-7', [
      {
        issueKey: 'NRT-7',
        lot: '2406A',
        udiDi: '00850000000012',
        categories: ['performance'],
        receivedAt: '2026-11-20',
        outcome: 'COMPLAINT',
      },
    ]);
    const state = await getPanelState(agent, f.deps);
    expect(state.lots).toEqual([
      { lot: 'X9', complaints: 0, considerCapa: false },
      { lot: '2406A', complaints: 1, considerCapa: false },
    ]);
  });

  it('flags a lot at the CAPA threshold', async () => {
    const f = withLots();
    f.settings.value.lotThreshold = 1;
    await f.lotIndex.replace('NRT-7', [
      {
        issueKey: 'NRT-7',
        lot: '2406A',
        udiDi: null,
        categories: [],
        receivedAt: '2026-11-20',
        outcome: 'COMPLAINT',
      },
    ]);
    expect((await getPanelState(agent, f.deps)).lots).toContainEqual({
      lot: '2406A',
      complaints: 1,
      considerCapa: true,
    });
  });

  it('counts only the rows of the request own project', async () => {
    const f = withLots();
    const row = (issueKey: string) => ({
      issueKey,
      lot: '2406A',
      udiDi: null,
      categories: [],
      receivedAt: '2026-11-20',
      outcome: 'COMPLAINT' as const,
    });
    await f.lotIndex.replace('NRT-7', [row('NRT-7')]);
    await f.lotIndex.replace('OTHER-3', [row('OTHER-3')]);
    expect((await getPanelState(agent, f.deps)).lots).toContainEqual({
      lot: '2406A',
      complaints: 1,
      considerCapa: false,
    });
  });

  it('starts the lot read without waiting for the name of the decider', async () => {
    const f = withLots();
    f.issues.names.set('acc-reviewer', 'Reviewer One');
    await submitDetermination(reviewer, complaint, f.deps);
    let release!: () => void;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    const nameRead = f.issues.displayName.bind(f.issues);
    f.issues.displayName = async (id: string) => {
      await gate;
      return nameRead(id);
    };
    let lotRead = false;
    const lots = f.lotIndex.complaintsSince.bind(f.lotIndex);
    f.lotIndex.complaintsSince = async (...args: Parameters<typeof lots>) => {
      lotRead = true;
      return lots(...args);
    };
    const state = getPanelState(agent, f.deps);
    await new Promise((done) => setTimeout(done, 0));
    expect(lotRead).toBe(true);
    release();
    await state;
  });

  it('gives no lots, and logs it, when the lot index cannot be read', async () => {
    const f = withLots();
    f.lotIndex.complaintsSince = async () => {
      throw new Error('SQL down');
    };
    const state = await getPanelState(agent, f.deps);
    expect(state.lots).toEqual([]);
    expect(f.log.lines.some((l) => l.message === 'lot index not read')).toBe(true);
  });

  it('shows no lots when the triage property is not the one Nightround wrote', async () => {
    const f = withLots();
    f.marks.triage.clear();
    let reads = 0;
    f.lotIndex.complaintsSince = async () => {
      reads += 1;
      return [];
    };
    expect((await getPanelState(agent, f.deps)).lots).toEqual([]);
    expect(reads).toBe(0);
  });

  it('reads no lots when the trusted triage names none', async () => {
    const f = withTriage();
    let reads = 0;
    f.lotIndex.complaintsSince = async () => {
      reads += 1;
      return [];
    };
    expect((await getPanelState(agent, f.deps)).lots).toEqual([]);
    expect(reads).toBe(0);
  });
});
