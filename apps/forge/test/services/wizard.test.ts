import { describe, expect, it } from 'vitest';
import { CORVANE_DEVICES, corvaneDataset, type DemoTicket } from '../../src/domain/demo/dataset';
import { seededRecord } from '../../src/domain/demo-load';
import type { Json } from '../../src/domain/json';
import { SEEDING_LEASE_MS, seedingActive } from '../../src/domain/settings';
import type { FindingRow, ScanRow } from '../../src/ports';
import { changeGate } from '../../src/services/admin';
import { ProjectTaken, RateLimitError, UserError } from '../../src/services/errors';
import { queueTriage } from '../../src/services/events';
import {
  createDemoProject,
  demoIssueType,
  finishDemoLoad,
  KEY_IN_TRASH,
  loadDemoBatch,
  removeDemoData,
  setupDevices,
  wizardState,
} from '../../src/services/wizard';
import { fakeDeps } from '../fakes';

const admin = { accountId: 'acc-admin' };
const dataset = corvaneDataset();
const BATCHES = 21;

function setup() {
  const f = fakeDeps();
  f.gates.admin = true;
  return f;
}
type F = ReturnType<typeof setup>;

async function loadAll(f: F) {
  for (let batch = 1; batch <= BATCHES; batch++) await loadDemoBatch(admin, { batch }, f.deps);
}

describe('admin only', () => {
  it('refuses a non-admin on every call', async () => {
    const f = setup();
    f.gates.admin = false;
    const refusal = /Only Jira admins/;
    await expect(wizardState(f.deps)).rejects.toThrow(refusal);
    await expect(createDemoProject(admin, f.deps)).rejects.toThrow(refusal);
    await expect(loadDemoBatch(admin, { batch: 1 }, f.deps)).rejects.toThrow(refusal);
    await expect(finishDemoLoad(admin, f.deps)).rejects.toThrow(refusal);
    await expect(setupDevices(admin, f.deps)).rejects.toThrow(refusal);
    await expect(removeDemoData(admin, f.deps)).rejects.toThrow(refusal);
    expect(f.demo.createdProjects).toEqual([]);
    expect(f.demo.deletedProjects).toEqual([]);
    expect(f.devices.installed).toEqual([]);
  });
});

describe('createDemoProject', () => {
  it('says the key is most likely held by the trash, and how to free it (R19)', async () => {
    const f = setup();
    f.demo.createError = new ProjectTaken(
      'key',
      "Project 'Corvane Support' uses this project key.",
    );
    await expect(createDemoProject(admin, f.deps)).rejects.toThrow(new UserError(KEY_IN_TRASH));
    expect(KEY_IN_TRASH).toBe(
      'Jira says the key CORV is still in use, most likely by a project in the Jira trash (Remove demo data puts the demo project there). A Jira admin can free it: in Jira, open Settings, then Spaces, then Trash, find Corvane Support and choose Delete now. That deletes it for good. Then create the project again.',
    );
    expect(f.settings.value.protectedProjects).not.toContain('CORV');
    expect(f.log.lines).toContainEqual({
      level: 'warn',
      message: 'demo project refused',
      data: { field: 'key' },
    });
  });

  it('says a project of that name exists when only the name is taken', async () => {
    const f = setup();
    f.demo.createError = new ProjectTaken('name', 'A project with that name already exists.');
    await expect(createDemoProject(admin, f.deps)).rejects.toThrow(
      'A project named Corvane Support already exists. Rename or remove it in Jira, then create the project again.',
    );
  });

  it('creates CORV as the user, protects it and records the plan', async () => {
    const f = setup();
    const state = await createDemoProject(admin, f.deps);
    expect(f.demo.createdProjects).toEqual([
      {
        key: 'CORV',
        name: 'Corvane Support',
        template: 'com.atlassian.servicedesk:simplified-external-service-desk',
        leadAccountId: 'acc-admin',
      },
    ]);
    expect(f.settings.value.protectedProjects).toEqual(['NRT', 'CORV']);
    expect(f.settings.setupValue.demo).toEqual({
      projectKey: 'CORV',
      loaded: 0,
      total: 418,
      finishedAt: null,
    });
    expect(state).toMatchObject({
      demoProject: { key: 'CORV', exists: true, protected: true },
      demo: { loaded: 0, total: 418, finishedAt: null, seeding: false },
      devices: { registry: null, reason: null },
      mcp: { appId: 'app-1', environment: 'development' },
    });
  });

  it('makes the admin the complaint reviewer when nobody is named, as saving Settings does', async () => {
    const f = setup();
    f.settings.value = { ...f.settings.value, reviewers: [] };
    await createDemoProject(admin, f.deps);
    expect(f.settings.value.reviewers).toEqual(['acc-admin']);
    expect(f.settings.value.protectedProjects).toEqual(['NRT', 'CORV']);
  });

  it('leaves named complaint reviewers alone', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    expect(f.settings.value.reviewers).toEqual(['acc-reviewer']);
  });

  it('gives step 5 the app ID and the environment the MCP command needs (spec §6.3)', async () => {
    const f = setup();
    expect((await wizardState(f.deps)).mcp).toEqual({ appId: 'app-1', environment: 'development' });
  });

  it('refuses the second time, and when the key is taken by another project', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    const refusal =
      'A project with key CORV already exists. Pick it under Protected projects, or remove it first.';
    await expect(createDemoProject(admin, f.deps)).rejects.toThrow(refusal);
    expect(f.demo.createdProjects).toHaveLength(1);
    expect(f.settings.value.protectedProjects).toEqual(['NRT', 'CORV']);
  });
});

describe('demoIssueType', () => {
  const type = (id: string, name: string, subtask = false) => ({ id, name, subtask });
  it('is the first non-subtask type that is not Developer escalation', () => {
    const project = {
      id: '1',
      key: 'CORV',
      issueTypes: [
        type('1', 'Sub-task', true),
        type('2', 'Developer escalation'),
        type('3', 'Report a problem'),
        type('4', 'Get IT help'),
      ],
    };
    expect(demoIssueType(project)).toMatchObject({ id: '3' });
    expect(demoIssueType({ ...project, issueTypes: project.issueTypes.slice(0, 2) })).toBeNull();
  });

  it('prefers the Support type, but not a Support sub-task', () => {
    const project = {
      id: '1',
      key: 'CORV',
      issueTypes: [
        type('1', 'New Feature'),
        type('2', 'Support', true),
        type('3', 'Support'),
        type('4', 'Bug'),
      ],
    };
    expect(demoIssueType(project)).toMatchObject({ id: '3' });
    expect(
      demoIssueType({ ...project, issueTypes: project.issueTypes.filter((t) => t.id !== '3') }),
    ).toMatchObject({ id: '1' });
  });
});

describe('loadDemoBatch', () => {
  it('loads all 21 batches: 418 seeds and marks, 412 closed, 2 determined with lots, 6 open', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadAll(f);
    expect(f.demo.issues.size).toBe(418);
    expect(f.demo.bulkCalls).toHaveLength(21);
    expect(f.demo.bulkCalls.at(-1)?.summaries).toHaveLength(18);
    // The type rule: not the sub-task, not Developer escalation.
    expect(new Set(f.demo.bulkCalls.map((c) => c.issueTypeId))).toEqual(new Set(['10022']));
    expect(f.marks.seeds.size).toBe(418);
    expect(f.marks.demoSeeds.size).toBe(418);
    expect(f.demo.countDone()).toBe(412);
    expect([...f.demo.issues.values()].filter((i) => i.seed.historical)).toHaveLength(412);
    expect(f.settings.setupValue.demo?.loaded).toBe(418);
    expect(f.demo.comments).toHaveLength(dataset.reduce((n, t) => n + t.comments.length, 0));

    expect(f.determinations.rows).toHaveLength(2);
    expect(f.demo.determinations).toHaveLength(2);
    expect(new Set(f.demo.determinations.map((d) => d.key))).toEqual(
      new Set(f.determinations.rows.map((r) => r.record.issueKey)),
    );
    expect(f.lotIndex.rows.length).toBeGreaterThanOrEqual(2);
    expect(f.lotIndex.rows.every((r) => r.outcome === 'COMPLAINT')).toBe(true);
  });

  it('creates each request with the seed property its dataset entry names', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    const call = f.demo.bulkCalls[0];
    expect(call?.seeds).toEqual(
      dataset
        .slice(0, 20)
        .map((t) => ({ schemaVersion: 1, id: t.seedId, historical: t.historical })),
    );
    expect(call?.summaries).toEqual(dataset.slice(0, 20).map((t) => t.summary));
  });

  it('adds the comments of a request in order, keeping which ones are internal', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    const first = dataset.find((t) => t.comments.length > 1);
    const key = first ? f.marks.demoSeeds.get(first.seedId) : undefined;
    if (!first || !key) throw new Error('no multi-comment request in batch 1');
    expect(f.demo.comments.filter((c) => c.key === key)).toEqual(
      first.comments.map((c) => ({ key, text: c.text, internal: c.internal })),
    );
  });

  it('walks a request that cannot be resolved from its first status through one step', async () => {
    const f = setup();
    f.demo.machine = {
      'Waiting for support': [
        { id: '11', name: 'Start work', toName: 'In progress', toCategory: 'indeterminate' },
      ],
      'In progress': [{ id: '21', name: 'Resolve', toName: 'Resolved', toCategory: 'done' }],
    };
    await createDemoProject(admin, f.deps);
    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    const closed = dataset.slice(0, 20).filter((t) => t.closed).length;
    expect(f.demo.countDone()).toBe(closed);
    expect(f.demo.moves).toHaveLength(closed * 2);
  });

  it('throws, naming the seed, when a request never reaches Done', async () => {
    const f = setup();
    f.demo.machine = {
      'Waiting for support': [
        { id: '11', name: 'Start work', toName: 'In progress', toCategory: 'indeterminate' },
      ],
      'In progress': [
        { id: '12', name: 'Pause', toName: 'Waiting for support', toCategory: 'new' },
      ],
    };
    await createDemoProject(admin, f.deps);
    await expect(loadDemoBatch(admin, { batch: 1 }, f.deps)).rejects.toThrow(
      /Request corv-\w-\d+ did not reach Done/,
    );
    // The load did not count the batch as done.
    expect(f.settings.setupValue.demo?.loaded).toBe(0);
  });

  it('a batch run twice creates nothing the second time', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    const first = await loadDemoBatch(admin, { batch: 1 }, f.deps);
    const comments = f.demo.comments.length;
    const second = await loadDemoBatch(admin, { batch: 1 }, f.deps);
    expect(first).toMatchObject({
      batch: 1,
      batches: 21,
      created: 20,
      skipped: 0,
      retryAfter: null,
    });
    expect(second).toMatchObject({ created: 0, skipped: 20, retryAfter: null });
    expect(f.demo.bulkCalls).toHaveLength(1);
    expect(f.demo.issues.size).toBe(20);
    expect(f.demo.comments).toHaveLength(comments);
    expect(f.settings.setupValue.demo?.loaded).toBe(20);
  });

  it('hands back retryAfter on a 429 and leaves the marks and the count alone', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    const seeds = new Set(f.marks.seeds);
    const demoSeeds = new Map(f.marks.demoSeeds);
    f.demo.bulkError = new RateLimitError(7);
    const result = await loadDemoBatch(admin, { batch: 2 }, f.deps);
    expect(result).toMatchObject({ batch: 2, created: 0, retryAfter: 7 });
    expect(f.marks.seeds).toEqual(seeds);
    expect(f.marks.demoSeeds).toEqual(demoSeeds);
    expect(f.settings.setupValue.demo?.loaded).toBe(20);
    expect(f.demo.issues.size).toBe(20);
    // The UI waits and calls the same batch again.
    f.demo.bulkError = null;
    expect(await loadDemoBatch(admin, { batch: 2 }, f.deps)).toMatchObject({
      created: 20,
      retryAfter: null,
    });
    expect(f.settings.setupValue.demo?.loaded).toBe(40);
  });

  it('hands back retryAfter when a 429 comes while the requests are filled in', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    f.demo.commentError = new RateLimitError(3);
    expect(await loadDemoBatch(admin, { batch: 1 }, f.deps)).toMatchObject({ retryAfter: 3 });
    expect(f.settings.setupValue.demo?.loaded).toBe(0);
  });

  /** Every request of batch 1 holds exactly its dataset comments, once, in order, and is closed or open as told. */
  async function expectBatchFilled(f: F) {
    for (const ticket of dataset.slice(0, 20)) {
      const key = f.marks.demoSeeds.get(ticket.seedId) ?? '';
      expect(key, ticket.seedId).not.toBe('');
      expect(
        f.demo.comments.filter((c) => c.key === key).map((c) => c.text),
        ticket.seedId,
      ).toEqual(ticket.comments.map((c) => c.text));
      expect((await f.demo.progress(key)).done, ticket.seedId).toBe(ticket.closed);
      expect(f.demo.determinations.filter((d) => d.key === key)).toHaveLength(
        ticket.determination ? 1 : 0,
      );
      expect(f.determinations.rows.filter((r) => r.record.issueKey === key)).toHaveLength(
        ticket.determination ? 1 : 0,
      );
    }
    expect(f.marks.doneSeeds.size).toBe(20);
  }

  it('resumes after a 429 in the middle of the fill: nothing doubled, nothing lost, loaded moves after the rerun', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    f.demo.commentFailAt = { call: 4, error: new RateLimitError(9) };
    const first = await loadDemoBatch(admin, { batch: 1 }, f.deps);
    expect(first).toMatchObject({ created: 20, retryAfter: 9 });
    expect(f.settings.setupValue.demo?.loaded).toBe(0);
    expect(f.marks.doneSeeds.size).toBeLessThan(20);

    const second = await loadDemoBatch(admin, { batch: 1 }, f.deps);
    expect(second).toMatchObject({ created: 0, retryAfter: null });
    expect(f.demo.bulkCalls).toHaveLength(1);
    expect(f.demo.issues.size).toBe(20);
    await expectBatchFilled(f);
    expect(f.settings.setupValue.demo?.loaded).toBe(20);
  });

  it('resumes after a 429 on a transition, and after a request that failed to close', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    f.demo.transitionFailAt = { call: 2, error: new RateLimitError(2) };
    expect(await loadDemoBatch(admin, { batch: 1 }, f.deps)).toMatchObject({ retryAfter: 2 });
    expect(f.settings.setupValue.demo?.loaded).toBe(0);
    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    await expectBatchFilled(f);
    expect(f.settings.setupValue.demo?.loaded).toBe(20);
  });

  it('a plain error mid-fill throws, and a rerun completes the batch', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    f.demo.commentFailAt = { call: 7, error: new Error('HTTP 500 Jira is down') };
    await expect(loadDemoBatch(admin, { batch: 1 }, f.deps)).rejects.toThrow('HTTP 500');
    expect(f.settings.setupValue.demo?.loaded).toBe(0);
    expect(await loadDemoBatch(admin, { batch: 1 }, f.deps)).toMatchObject({ retryAfter: null });
    await expectBatchFilled(f);
    expect(f.settings.setupValue.demo?.loaded).toBe(20);
  });

  it('resumes the determined requests without a second record', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadAll(f);
    // Pretend the last fill of the batch holding a determined request never got its done mark.
    const ticket = dataset.find((t) => t.role === 'determined');
    if (!ticket) throw new Error('no determined request');
    f.marks.doneSeeds.delete(ticket.seedId);
    const index = dataset.indexOf(ticket);
    await loadDemoBatch(admin, { batch: Math.floor(index / 20) + 1 }, f.deps);
    const key = f.marks.demoSeeds.get(ticket.seedId) ?? '';
    expect(f.determinations.rows.filter((r) => r.record.issueKey === key)).toHaveLength(1);
    expect(f.demo.comments.filter((c) => c.key === key)).toHaveLength(ticket.comments.length);
    expect(f.demo.issues.size).toBe(418);
  });

  it('a failed seed mark after the bulk create does not make a rerun create the batch again', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    f.marks.failMarkSeedsOnce = true;
    await expect(loadDemoBatch(admin, { batch: 1 }, f.deps)).rejects.toThrow('batchSet seed');
    expect(f.marks.pendingBatches.has(1)).toBe(true);
    expect(f.demo.issues.size).toBe(20);

    const second = await loadDemoBatch(admin, { batch: 1 }, f.deps);
    expect(second).toMatchObject({ created: 0, retryAfter: null });
    expect(f.demo.bulkCalls).toHaveLength(1);
    expect(f.demo.issues.size).toBe(20);
    expect(f.marks.seeds.size).toBe(20);
    expect(f.marks.pendingBatches.size).toBe(0);
    await expectBatchFilled(f);
  });

  it('finds requests by their seed property when the mapping was never written', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    f.marks.failSetDemoSeedsOnce = true;
    await expect(loadDemoBatch(admin, { batch: 1 }, f.deps)).rejects.toThrow('demo-seed');
    expect(f.marks.demoSeeds.size).toBe(0);
    expect(f.marks.seeds.size).toBe(0);

    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    expect(f.demo.bulkCalls).toHaveLength(1);
    expect(f.demo.issues.size).toBe(20);
    expect(f.marks.demoSeeds.size).toBe(20);
    expect(f.marks.seeds.size).toBe(20);
    expect(f.marks.pendingBatches.size).toBe(0);
    await expectBatchFilled(f);
    expect(f.settings.setupValue.demo?.loaded).toBe(20);
  });

  it('creates only the seeds Jira does not have when a pending batch is half made', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    // Forget the last 3 requests' marks, as if the run had died, but keep 17 in Jira's view.
    const last = dataset.slice(17, 20);
    for (const t of last) {
      const key = f.marks.demoSeeds.get(t.seedId) as string;
      f.demo.issues.delete(key);
      f.marks.demoSeeds.delete(t.seedId);
      f.marks.doneSeeds.delete(t.seedId);
    }
    f.marks.pendingBatches.add(1);
    const result = await loadDemoBatch(admin, { batch: 1 }, f.deps);
    expect(result.created).toBe(3);
    expect(f.demo.issues.size).toBe(20);
  });

  it('refuses a batch out of range, or before the project exists', async () => {
    const f = setup();
    await expect(loadDemoBatch(admin, { batch: 1 }, f.deps)).rejects.toThrow(
      'Create the demo project first.',
    );
    await createDemoProject(admin, f.deps);
    await expect(loadDemoBatch(admin, { batch: 0 }, f.deps)).rejects.toThrow(/Pick a batch/);
    await expect(loadDemoBatch(admin, { batch: 22 }, f.deps)).rejects.toThrow(
      'Pick a batch from 1 to 21.',
    );
    await expect(loadDemoBatch(admin, { batch: 'x' }, f.deps)).rejects.toThrow();
    expect(f.demo.bulkCalls).toEqual([]);
  });

  it('keeps an abandoned load from muting triage: the flag expires on its own', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    for (let batch = 1; batch <= 5; batch++) await loadDemoBatch(admin, { batch }, f.deps);
    const open = f.settings.setupValue;
    expect(open.seedingInProgress).toBe(true);
    expect(seedingActive(open, f.time.now)).toBe(true);
    // While the lease holds, a new request is not triaged.
    expect(await queueTriage('CORV-1', 'created', f.deps)).toBe(false);
    f.time.tick(SEEDING_LEASE_MS + 1);
    expect(seedingActive(f.settings.setupValue, f.time.now)).toBe(false);
    expect(await queueTriage('CORV-1', 'created', f.deps)).toBe(true);
    expect(f.queue.triage).toHaveLength(1);
  });

  it('extends the lease with every batch', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    const first = f.settings.setupValue.seedingUntil;
    f.time.tick(60_000);
    await loadDemoBatch(admin, { batch: 2 }, f.deps);
    expect(Date.parse(f.settings.setupValue.seedingUntil ?? '')).toBe(
      Date.parse(first ?? '') + 60_000,
    );
  });
});

describe('loadDemoBatch in parallel (P5)', () => {
  it('P5: loads batch 3 before batch 2 without refusing', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    await expect(loadDemoBatch(admin, { batch: 3 }, f.deps)).resolves.toMatchObject({
      batch: 3,
      retryAfter: null,
    });
    expect((await wizardState(f.deps)).demo.loaded).toBe(40);
    expect((await wizardState(f.deps)).demo.doneBatches).toEqual([1, 3]);
  });

  it('Review Focus 1: two batches that finish together both count', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await Promise.all([
      loadDemoBatch(admin, { batch: 1 }, f.deps),
      loadDemoBatch(admin, { batch: 2 }, f.deps),
    ]);
    expect((await wizardState(f.deps)).demo.loaded).toBe(40);
    expect(f.marks.doneBatches).toEqual(new Set([1, 2]));
  });

  it('Review Focus 1: a stale setup write that lands last loses no batch and no field', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    // Hold batch 1's last setup write (it counted only itself) until batch 2 has fully finished.
    const save = f.settings.saveSetup.bind(f.settings);
    let reached!: () => void;
    const held = new Promise<void>((resolve) => {
      reached = resolve;
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let holding = true;
    f.settings.saveSetup = async (value) => {
      if (holding && value.demo?.loaded === 20) {
        holding = false;
        reached();
        await gate;
      }
      return save(value);
    };
    const first = loadDemoBatch(admin, { batch: 1 }, f.deps);
    await held;
    f.time.tick(30_000);
    await loadDemoBatch(admin, { batch: 2 }, f.deps);
    release();
    await first;

    // The stored counter is stale, but the count comes from the batch-done marks.
    expect(f.settings.setupValue.demo?.loaded).toBe(20);
    const state = await wizardState(f.deps);
    expect(state.demo).toMatchObject({ loaded: 40, total: 418, finishedAt: null, seeding: true });
    expect(state.demo.doneBatches).toEqual([1, 2]);
    expect(f.settings.setupValue).toMatchObject({
      seedingInProgress: true,
      demo: { projectKey: 'CORV', total: 418, finishedAt: null },
    });
  });

  it('a batch never shortens a lease that a parallel batch already renewed', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    // A parallel batch that read the clock later has already pushed the lease further out.
    const later = new Date(f.time.now.getTime() + SEEDING_LEASE_MS + 60_000).toISOString();
    f.settings.setupValue = { ...f.settings.setupValue, seedingUntil: later };
    await loadDemoBatch(admin, { batch: 2 }, f.deps);
    expect(f.settings.setupValue.seedingUntil).toBe(later);
  });

  it('finishDemoLoad refuses until every batch is marked done, and names how many are loaded', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    for (const batch of [1, 2, 3]) await loadDemoBatch(admin, { batch }, f.deps);
    await expect(finishDemoLoad(admin, f.deps)).rejects.toThrow(
      'Only 60 of 418 requests are loaded. Load every batch first.',
    );
  });

  it('finishDemoLoad goes by the marks, not by the stored counter', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    for (let batch = 1; batch <= 20; batch++) await loadDemoBatch(admin, { batch }, f.deps);
    const demo = f.settings.setupValue.demo;
    if (!demo) throw new Error('no demo record');
    // A stored counter that says everything is in, while batch 21 has no done mark.
    f.settings.setupValue = { ...f.settings.setupValue, demo: { ...demo, loaded: 418 } };
    await expect(finishDemoLoad(admin, f.deps)).rejects.toThrow(
      'Only 400 of 418 requests are loaded. Load every batch first.',
    );
    expect(f.queue.triage).toEqual([]);
  });

  it('a finished load reports every request as loaded, even with no batch-done marks (sites loaded before the marks)', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    const demo = f.settings.setupValue.demo;
    if (!demo) throw new Error('no demo record');
    f.settings.setupValue = {
      ...f.settings.setupValue,
      demo: { ...demo, loaded: 418, finishedAt: '2026-12-01T10:04:00.000Z' },
    };
    expect(f.marks.doneBatches.size).toBe(0);
    expect((await wizardState(f.deps)).demo).toMatchObject({ loaded: 418, total: 418 });
  });

  it('counts the short last batch as 18', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadDemoBatch(admin, { batch: 21 }, f.deps);
    expect((await wizardState(f.deps)).demo).toMatchObject({ loaded: 18, doneBatches: [21] });
    expect(f.settings.setupValue.demo?.loaded).toBe(18);
  });

  it('a batch that fails is not marked done', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    f.demo.bulkError = new Error('HTTP 500 Jira is down');
    await expect(loadDemoBatch(admin, { batch: 2 }, f.deps)).rejects.toThrow('HTTP 500');
    expect(f.marks.doneBatches.size).toBe(0);
    f.demo.bulkError = new RateLimitError(4);
    expect(await loadDemoBatch(admin, { batch: 2 }, f.deps)).toMatchObject({ retryAfter: 4 });
    expect(f.marks.doneBatches.size).toBe(0);
    expect((await wizardState(f.deps)).demo).toMatchObject({ loaded: 0, doneBatches: [] });
  });

  it('Remove demo data deletes the batch-done marks too', async () => {
    const f = setup();
    withGateProject(f);
    await createDemoProject(admin, f.deps);
    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    await loadDemoBatch(admin, { batch: 4 }, f.deps);
    expect(f.marks.doneBatches.size).toBe(2);
    const state = await removeDemoData(admin, f.deps);
    expect(f.marks.doneBatches.size).toBe(0);
    expect(state.demo).toMatchObject({ loaded: 0, doneBatches: [] });
  });

  it('a state with no demo record reports nothing loaded, whatever marks exist', async () => {
    const f = setup();
    await f.marks.setBatchDone(1);
    expect((await wizardState(f.deps)).demo).toMatchObject({ loaded: 0, doneBatches: [] });
  });
});

describe('finishDemoLoad', () => {
  it('is refused before the last batch', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    await expect(finishDemoLoad(admin, f.deps)).rejects.toThrow(
      'Only 20 of 418 requests are loaded. Load every batch first.',
    );
    expect(f.queue.triage).toEqual([]);
    expect(f.settings.setupValue.seedingInProgress).toBe(true);
  });

  it('turns seeding off and queues live triage for the 6 open requests only', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadAll(f);
    const state = await finishDemoLoad(admin, f.deps);
    expect(f.settings.setupValue).toMatchObject({ seedingInProgress: false, seedingUntil: null });
    expect(state.demo).toMatchObject({ loaded: 418, total: 418, seeding: false });
    expect(state.demo.finishedAt).toBe(f.time.now.toISOString());
    const open = dataset
      .filter((t) => !t.closed)
      .map((t) => f.marks.demoSeeds.get(t.seedId))
      .sort();
    expect(open).toHaveLength(6);
    expect(f.queue.triage.map((j) => j.issueKey).sort()).toEqual(open);
    expect(f.queue.triage.every((j) => j.reason === 'created')).toBe(true);
    // Historical requests carry the mark and the property; the open ones carry the mark only.
    const seedOf = (key: string | undefined) => f.demo.issues.get(key ?? '')?.seed;
    expect(open.every((key) => seedOf(key)?.historical === false)).toBe(true);
  });

  it('can be retried when queueing fails midway: finishedAt is set last', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadAll(f);
    const push = f.queue.pushTriage.bind(f.queue);
    let calls = 0;
    f.queue.pushTriage = async (job) => {
      calls += 1;
      if (calls === 3) throw new Error('queue down');
      return push(job);
    };
    await expect(finishDemoLoad(admin, f.deps)).rejects.toThrow('queue down');
    expect(f.settings.setupValue.demo?.finishedAt).toBeNull();
    expect(f.settings.setupValue.seedingInProgress).toBe(false);
    const state = await finishDemoLoad(admin, f.deps);
    expect(state.demo.finishedAt).not.toBeNull();
    expect(new Set(f.queue.triage.map((j) => j.issueKey)).size).toBe(6);
  });

  it('queues nothing a second time', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadAll(f);
    await finishDemoLoad(admin, f.deps);
    await finishDemoLoad(admin, f.deps);
    expect(f.queue.triage).toHaveLength(6);
  });
});

describe('setupDevices', () => {
  it('writes the SQL registry as the app, then records the Assets ids', async () => {
    const f = setup();
    const state = await setupDevices(admin, f.deps);
    expect(CORVANE_DEVICES.products).toHaveLength(2);
    expect(CORVANE_DEVICES.lots).toHaveLength(6);
    expect(f.devices.installed).toEqual([CORVANE_DEVICES]);
    expect(f.demo.assetCalls).toEqual([CORVANE_DEVICES]);
    expect(f.settings.setupValue.devices).toEqual({
      registry: 'assets',
      schemaId: '7',
      productTypeId: '71',
      lotTypeId: '72',
    });
    expect(state.devices).toEqual({ registry: 'assets', reason: null });
  });

  it('keeps the SQL registry, with the reason cut to 300 characters, when Assets fails', async () => {
    const f = setup();
    f.demo.assetsError = new Error(`Create the object schema failed: ${'x'.repeat(500)}`);
    const state = await setupDevices(admin, f.deps);
    expect(f.devices.installed).toHaveLength(1);
    expect(f.devices.info.products).toHaveLength(2);
    expect(f.devices.info.lots).toHaveLength(6);
    expect(f.settings.setupValue.devices?.registry).toBe('sql');
    expect(f.settings.setupValue.devices?.reason).toHaveLength(300);
    expect(state.devices.registry).toBe('sql');
    expect(state.devices.reason).toMatch(/^Create the object schema failed: x/);
  });

  it('records nothing when the SQL registry itself cannot be written', async () => {
    const f = setup();
    f.devices.failInstall = true;
    await expect(setupDevices(admin, f.deps)).rejects.toThrow('sql down');
    expect(f.demo.assetCalls).toEqual([]);
    expect(f.settings.setupValue.devices).toBeNull();
  });
});

const statuses = [
  { id: '1', name: 'Waiting for support', statusCategory: 'TODO', statusReference: 'r-new' },
  { id: '3', name: 'Resolved', statusCategory: 'DONE', statusReference: 'r-done' },
];
const transition = (id: string, to: string): Json => ({
  id,
  name: `to ${to}`,
  toStatusReference: to,
  validators: [],
});

/** CORV as the gate reads it: one workflow of its own that the project's one issue type uses. */
function withGateProject(f: F) {
  f.gates.projects.set('CORV', {
    id: '10100',
    key: 'CORV',
    issueTypes: [{ id: '10022', name: 'Report a problem', subtask: false }],
  });
  f.gates.bundle = {
    statuses,
    workflows: [
      {
        id: 'w9',
        name: 'CORV workflow',
        version: { id: 'v-w9', versionNumber: 1 },
        statuses: statuses.map((s) => ({ statusReference: s.statusReference })),
        transitions: [transition('21', 'r-done')],
      },
    ],
  };
  f.gates.usages.set('w9', { otherProjects: 0, issueTypeIds: ['10022'] });
}

const scan = (id: string, projectKey: string): Omit<ScanRow, 'seq'> => ({
  id,
  projectKey,
  windowDays: 90,
  startedBy: 'acc-admin',
  startedAt: '2026-11-30T03:00:00.000Z',
  finishedAt: null,
  status: 'done',
  issueIds: null,
  cursor: 0,
  total: null,
  capped: false,
  reviewed: 0,
  evaluated: 0,
  candidates: 0,
  held: 0,
  skipped: 0,
  llmCalls: 0,
  error: null,
  updatedAt: '2026-11-30T03:00:00.000Z',
});

const finding = (scanId: string, issueKey: string): FindingRow => ({
  scanId,
  issueKey,
  position: 0,
  score: 50,
  verdict: 'possible',
  harmSignal: false,
  held: false,
  evidence: [],
  categories: [],
  lots: [],
  mode: 'hybrid',
  resolvedAt: null,
  closedBy: null,
  status: 'open',
  actor: null,
  reason: null,
  updatedAt: '2026-11-30T03:00:00.000Z',
  contentHash: null,
  carriedFrom: null,
});

describe('removeDemoData', () => {
  it('deletes the project, every row and key of it and the setup, and keeps other projects', async () => {
    const f = setup();
    withGateProject(f);
    await createDemoProject(admin, f.deps);
    await loadAll(f);
    await finishDemoLoad(admin, f.deps);
    await setupDevices(admin, f.deps);
    await f.scans.create(scan('s-corv', 'CORV'));
    await f.scans.create(scan('s-nrt', 'NRT'));
    await f.findings.insert(finding('s-corv', 'CORV-3'));
    await f.findings.insert(finding('s-nrt', 'NRT-3'));
    await f.marks.markSeed('NRT-5');
    await f.marks.setTriageHash('CORV-9', 'h');
    const decision = {
      id: 'rd-1',
      issueKey: 'CORV-3',
      determinationId: 'rec-1',
      regime: 'FDA' as const,
      outcome: 'NOT_APPLICABLE' as const,
      reportedOn: null,
      reference: null,
      rationale: null,
      decidedBy: 'acc-reviewer',
      decidedAt: '2026-12-01T09:00:00.000Z',
    };
    await f.reportability.insert(decision);
    await f.reportability.insert({ ...decision, id: 'rd-2', issueKey: 'NRT-3' });

    const state = await removeDemoData(admin, f.deps);

    expect(f.demo.deletedProjects).toEqual(['CORV']);
    expect(f.determinations.rows).toEqual([]);
    expect(f.reportability.rows.map((r) => r.issueKey)).toEqual(['NRT-3']);
    expect(f.lotIndex.rows).toEqual([]);
    expect([...f.scans.rows.keys()]).toEqual(['s-nrt']);
    expect(f.findings.rows.map((r) => r.issueKey)).toEqual(['NRT-3']);
    expect([...f.marks.seeds]).toEqual(['NRT-5']);
    expect(f.marks.demoSeeds.size).toBe(0);
    expect(f.marks.doneSeeds.size).toBe(0);
    expect(f.marks.triage.size).toBe(0);
    expect(f.devices.cleared).toEqual([CORVANE_DEVICES]);
    expect(f.settings.value.protectedProjects).toEqual(['NRT']);
    expect(f.settings.setupValue).toMatchObject({
      demo: null,
      devices: null,
      seedingInProgress: false,
      seedingUntil: null,
    });
    expect(state).toMatchObject({
      demoProject: { exists: false, protected: false },
      demo: { loaded: 0, total: 418, finishedAt: null },
      devices: { registry: null },
      gate: null,
    });
    expect(state.note).toMatch(/Assets schema stays/);
  });

  it('mentions the Assets schema whenever devices were set up, even when Assets failed', async () => {
    const f = setup();
    withGateProject(f);
    f.demo.assetsError = new Error('no Assets');
    await createDemoProject(admin, f.deps);
    await setupDevices(admin, f.deps);
    expect((await removeDemoData(admin, f.deps)).note).toMatch(/Assets schema stays/);
  });

  it('says nothing about Assets when devices were never set up', async () => {
    const f = setup();
    withGateProject(f);
    await createDemoProject(admin, f.deps);
    expect((await removeDemoData(admin, f.deps)).note).toBeUndefined();
  });

  it('leaves a CORV that Nightround did not create, and everything stored for it, untouched', async () => {
    const f = setup();
    // A project somebody else made: createDemoProject was never run, so setup.demo is null.
    await f.demo.createProject({ key: 'CORV', name: 'Mine', template: 't', leadAccountId: 'x' });
    await f.determinations.insert(
      seededRecord(dataset.find((t) => t.role === 'determined') as DemoTicket, 'CORV-1', {
        id: 'r1',
        decidedBy: 'acc-admin',
        now: f.time.now,
      }),
      'h',
    );
    await f.scans.create(scan('s-corv', 'CORV'));
    await f.findings.insert(finding('s-corv', 'CORV-3'));
    await f.marks.markSeed('CORV-1');
    await f.marks.setDemoSeeds([['corv-r-0001', 'CORV-1']]);
    f.settings.value.protectedProjects.push('CORV');

    await expect(removeDemoData(admin, f.deps)).rejects.toThrow(
      'Nightround did not create project CORV, so it will not remove it. Remove it in Jira if you need to.',
    );

    expect(f.demo.deletedProjects).toEqual([]);
    expect(f.demo.projects.has('CORV')).toBe(true);
    expect(f.determinations.rows).toHaveLength(1);
    expect(f.scans.rows.size).toBe(1);
    expect(f.findings.rows).toHaveLength(1);
    expect(f.marks.seeds.has('CORV-1')).toBe(true);
    expect(f.marks.demoSeeds.size).toBe(1);
    expect(f.settings.value.protectedProjects).toContain('CORV');
    expect(f.devices.cleared).toEqual([]);
  });

  it('takes the gate off before it deletes anything', async () => {
    const f = setup();
    withGateProject(f);
    await createDemoProject(admin, f.deps);
    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    await changeGate('CORV', 'attach', f.deps);
    expect(f.settings.gateRecords.CORV?.state).toBe('gated');
    expect((await wizardState(f.deps)).gate).toBe('gated');

    await removeDemoData(admin, f.deps);

    expect(f.gates.applied).toHaveLength(2);
    expect(f.settings.gateRecords.CORV?.state).toBe('not-gated');
    expect(f.demo.deletedProjects).toEqual(['CORV']);
  });

  it('stops, and deletes nothing, when removing the gate reports errors', async () => {
    const f = setup();
    withGateProject(f);
    await createDemoProject(admin, f.deps);
    await loadAll(f);
    await changeGate('CORV', 'attach', f.deps);
    f.gates.applyResult = { ok: false, errors: ['INVALID_TRANSITION'] };

    await expect(removeDemoData(admin, f.deps)).rejects.toThrow(
      'Could not take the gate off CORV, so nothing was deleted. INVALID_TRANSITION',
    );

    expect(f.demo.deletedProjects).toEqual([]);
    expect(f.determinations.rows).toHaveLength(2);
    expect(f.marks.seeds.size).toBe(418);
    expect(f.settings.value.protectedProjects).toContain('CORV');
    expect(f.settings.setupValue.demo).not.toBeNull();
  });

  it('also clears the done and pending marks', async () => {
    const f = setup();
    withGateProject(f);
    await createDemoProject(admin, f.deps);
    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    await f.marks.setBatchPending(2, true);
    await removeDemoData(admin, f.deps);
    expect(f.marks.doneSeeds.size).toBe(0);
    expect(f.marks.pendingBatches.size).toBe(0);
  });

  it('finishes the clean-up when the project is already gone', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadDemoBatch(admin, { batch: 1 }, f.deps);
    f.demo.projects.delete('CORV');
    await removeDemoData(admin, f.deps);
    expect(f.demo.deletedProjects).toEqual([]);
    expect(f.marks.seeds.size).toBe(0);
    expect(f.settings.setupValue.demo).toBeNull();
  });
});

describe('logs', () => {
  it('carry keys and counts, never ticket text', async () => {
    const f = setup();
    await createDemoProject(admin, f.deps);
    await loadAll(f);
    await finishDemoLoad(admin, f.deps);
    const logged = JSON.stringify(f.log.lines);
    for (const t of dataset.slice(0, 50)) expect(logged).not.toContain(t.summary);
  });
});
