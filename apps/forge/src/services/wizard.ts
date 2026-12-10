import { SCHEMA_VERSION } from '@nightround/contract';
import { determinationHash } from '@nightround/contract/hash';
import { triage } from '@nightround/screening';
import { z } from 'zod';
import type { WizardState } from '../api-types';
import { contentHash, fullText, type IssueSnapshot, issueSegments } from '../domain/content';
import {
  CORVANE_DEVICES,
  corvaneDataset,
  DEMO_PROJECT,
  type DemoTicket,
} from '../domain/demo/dataset';
import { batchSlice, demoBatches, pickDoneTransition, seededRecord } from '../domain/demo-load';
import { toProperty } from '../domain/determination';
import { contractIdentifiers } from '../domain/identifiers';
import { lotIndexRows } from '../domain/lots';
import { mapLimit } from '../domain/night-round';
import { SEEDING_LEASE_MS, type Setup, seedingActive } from '../domain/settings';
import { buildTriageProperty } from '../domain/triage-property';
import type { Deps, ProjectInfo } from '../ports';
import { changeGate, gateStatus, requireAdmin } from './admin';
import { ProjectTaken, RateLimitError, UserError, userParse } from './errors';
import { queueTriage } from './events';

/**
 * The wizard's data-loading steps. Each step reads `setup`, changes its part and saves it; there is
 * no lock. The UI runs up to three demo batches at once (P5), so those writes race: the only fields a
 * batch writes are the seeding lease and `demo.loaded`, and every other field holds still while a
 * load runs (the page keeps device setup and the load apart). So a lost write can only lose a lease
 * renewal or a counter, and the count shown is always taken from the batch-done marks instead.
 */

/** The issue type the demo load uses is never this one (it belongs to the Developer escalation flow). */
const ESCALATION_TYPE = 'Developer escalation';
/** A request is walked through at most this many non-Done steps on its way to Done. */
const MAX_CLOSE_STEPS = 3;
/** Requests worked on at once inside one batch. */
const DEMO_CONCURRENCY = 5;
/** Longest reason kept when Assets cannot be set up. */
const REASON_MAX = 300;

const message = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, REASON_MAX);

let dataset: DemoTicket[] | null = null;
/** The 418 requests, built once per process (the same on every call). */
function demoDataset(): DemoTicket[] {
  dataset ??= corvaneDataset();
  return dataset;
}

/**
 * The non-subtask type named "Support" if the project has one, else the first non-subtask type that
 * is not "Developer escalation"; null when there is none.
 */
export function demoIssueType(project: ProjectInfo): { id: string; name: string } | null {
  return (
    project.issueTypes.find((t) => !t.subtask && t.name === 'Support') ??
    project.issueTypes.find((t) => !t.subtask && t.name !== ESCALATION_TYPE) ??
    null
  );
}

/** The batches with a done mark, and the requests in them (the last batch holds 18). */
async function loadedCount(deps: Deps): Promise<{ loaded: number; doneBatches: number[] }> {
  const all = demoDataset();
  const done = await deps.marks.batchesDone(demoBatches(all.length));
  const doneBatches = [...done].sort((a, b) => a - b);
  const loaded = doneBatches.reduce((n, batch) => n + batchSlice(all, batch).length, 0);
  return { loaded, doneBatches };
}

function stateOf(args: {
  setup: Setup;
  count: { loaded: number; doneBatches: number[] };
  protectedProjects: string[];
  exists: boolean;
  gate: WizardState['gate'];
  mcp: WizardState['mcp'];
  now: Date;
}): WizardState {
  const { setup } = args;
  return {
    demoProject: {
      key: DEMO_PROJECT.key,
      exists: args.exists,
      protected: args.protectedProjects.includes(DEMO_PROJECT.key),
    },
    demo: {
      // Without a demo record the marks are not Nightround's load (Remove demo data clears them).
      // A finished load had every batch in (finish refuses otherwise), so a site loaded before
      // batch-done marks existed still reads as fully loaded.
      loaded: setup.demo ? (setup.demo.finishedAt ? setup.demo.total : args.count.loaded) : 0,
      total: setup.demo?.total ?? demoDataset().length,
      doneBatches: setup.demo ? args.count.doneBatches : [],
      finishedAt: setup.demo?.finishedAt ?? null,
      seeding: seedingActive(setup, args.now),
    },
    devices: { registry: setup.devices?.registry ?? null, reason: setup.devices?.reason ?? null },
    gate: args.exists ? args.gate : null,
    mcp: args.mcp,
  };
}

/** Spec §6.3 step 5: the MCP server URL takes the app ID; tool names end in the environment. */
function mcpOf(deps: Deps): WizardState['mcp'] {
  const { appId, environmentType } = deps.app.info();
  return { appId, environment: environmentType.toLowerCase() };
}

async function readState(deps: Deps): Promise<WizardState> {
  const [setup, settings, gates, project, count] = await Promise.all([
    deps.settings.setup(),
    deps.settings.settings(),
    deps.settings.gates(),
    deps.demo.project(DEMO_PROJECT.key),
    loadedCount(deps),
  ]);
  return stateOf({
    setup,
    count,
    protectedProjects: settings.protectedProjects,
    exists: project !== null,
    gate: gates[DEMO_PROJECT.key]?.state ?? null,
    mcp: mcpOf(deps),
    now: deps.clock(),
  });
}

export async function wizardState(deps: Deps): Promise<WizardState> {
  await requireAdmin(deps);
  return readState(deps);
}

/** R19: the wizard found no live CORV, so a key conflict is most likely the trash. */
export const KEY_IN_TRASH = `Jira says the key ${DEMO_PROJECT.key} is still in use, most likely by a project in the Jira trash (Remove demo data puts the demo project there). A Jira admin can free it: in Jira, open Settings, then Spaces, then Trash, find ${DEMO_PROJECT.name} and choose Delete now. That deletes it for good. Then create the project again.`;
export const NAME_TAKEN = `A project named ${DEMO_PROJECT.name} already exists. Rename or remove it in Jira, then create the project again.`;

export async function createDemoProject(
  ctx: { accountId: string },
  deps: Deps,
): Promise<WizardState> {
  await requireAdmin(deps);
  if (await deps.demo.project(DEMO_PROJECT.key)) {
    throw new UserError(
      `A project with key ${DEMO_PROJECT.key} already exists. Pick it under Protected projects, or remove it first.`,
    );
  }
  try {
    await deps.demo.createProject({
      key: DEMO_PROJECT.key,
      name: DEMO_PROJECT.name,
      template: DEMO_PROJECT.template,
      leadAccountId: ctx.accountId,
    });
  } catch (error) {
    if (error instanceof ProjectTaken) {
      deps.log.warn('demo project refused', { field: error.field });
      throw new UserError(error.field === 'key' ? KEY_IN_TRASH : NAME_TAKEN);
    }
    throw error;
  }
  // A fresh install names no complaint reviewer, so the demo's own panel could not take a
  // determination. Like saving Settings with nobody listed, the admin who runs the demo becomes
  // the reviewer; named reviewers are left alone.
  const settings = await deps.settings.settings();
  const protect = !settings.protectedProjects.includes(DEMO_PROJECT.key);
  const nameReviewer = settings.reviewers.length === 0;
  if (protect || nameReviewer) {
    await deps.settings.saveSettings({
      ...settings,
      protectedProjects: protect
        ? [...settings.protectedProjects, DEMO_PROJECT.key]
        : settings.protectedProjects,
      reviewers: nameReviewer ? [ctx.accountId] : settings.reviewers,
    });
  }
  const setup = await deps.settings.setup();
  await deps.settings.saveSetup({
    ...setup,
    demo: {
      projectKey: DEMO_PROJECT.key,
      loaded: 0,
      total: demoDataset().length,
      finishedAt: null,
    },
  });
  deps.log.info('demo project created', { projectKey: DEMO_PROJECT.key });
  return readState(deps);
}

const BatchInputSchema = z.object({
  batch: z.number().int('Pick a whole batch number.').min(1, 'Pick a batch from 1.'),
});

export interface DemoBatchResult {
  batch: number;
  batches: number;
  created: number;
  skipped: number;
  /** Seconds to wait before calling the same batch again; null when the batch ran. */
  retryAfter: number | null;
}

/**
 * Walks a request to Done: a done transition if one is offered, else one step towards it, at most
 * MAX_CLOSE_STEPS steps. The adapter sends the resolution when Jira asks for one.
 */
async function closeRequest(key: string, ticket: DemoTicket, deps: Deps): Promise<void> {
  for (let step = 0; step <= MAX_CLOSE_STEPS; step++) {
    const options = await deps.demo.transitions(key);
    const done = pickDoneTransition(options);
    if (done) return deps.demo.transition(key, done.id);
    const next = options.find((t) => t.toCategory !== 'done');
    if (!next || step === MAX_CLOSE_STEPS) break;
    await deps.demo.transition(key, next.id);
  }
  throw new Error(`Request ${ticket.seedId} did not reach Done`);
}

/** The lots and UDIs of a determined request, read the way triage reads it, on the rules alone. */
async function lotTriage(ticket: DemoTicket, issueKey: string, now: Date) {
  const issue: IssueSnapshot = {
    key: issueKey,
    projectKey: DEMO_PROJECT.key,
    issueTypeId: '',
    created: now.toISOString(),
    status: { name: 'Done', category: 'done' },
    summary: ticket.summary,
    description: ticket.description,
    comments: ticket.comments.map((c, i) => ({
      id: String(i),
      text: c.text,
      created: now.toISOString(),
      nightround: false,
    })),
    properties: { triage: null, determination: null, seed: null },
  };
  const segments = issueSegments(issue);
  const result = await triage(segments);
  return buildTriageProperty(
    result,
    contractIdentifiers(fullText(segments), now.getUTCFullYear()),
    contentHash(segments),
    now.toISOString(),
  );
}

async function finishTicket(
  key: string,
  ticket: DemoTicket,
  accountId: string,
  deps: Deps,
): Promise<void> {
  // Resumable: a rerun picks up where the last one stopped. Comments go in a fixed order, so the
  // first `progress.comments` are already there.
  const progress = await deps.demo.progress(key);
  for (const comment of ticket.comments.slice(progress.comments)) {
    await deps.demo.comment(key, comment.text, comment.internal);
  }
  if (ticket.closed && !progress.done) await closeRequest(key, ticket, deps);
  if (ticket.determination) {
    const now = deps.clock();
    let record = await deps.determinations.latestFor(key);
    if (!record) {
      record = seededRecord(ticket, key, { id: deps.ids(), decidedBy: accountId, now });
      await deps.determinations.insert(record, determinationHash(record));
    }
    // Both of these replace what they wrote before, so a repeat is harmless.
    await deps.lotIndex.replace(key, lotIndexRows(record, await lotTriage(ticket, key, now)));
    await deps.demo.setDetermination(key, toProperty(record));
  }
  await deps.marks.markDemoDone([ticket.seedId]);
}

/**
 * Renews the seeding lease. It reads setup just before it writes, to keep the window in which a
 * parallel batch's write can be lost small, and never moves the lease earlier than a parallel batch
 * already set it.
 */
async function renewLease(now: Date, deps: Deps): Promise<void> {
  const setup = await deps.settings.setup();
  const mine = now.getTime() + SEEDING_LEASE_MS;
  const theirs = setup.seedingUntil === null ? 0 : Date.parse(setup.seedingUntil);
  await deps.settings.saveSetup({
    ...setup,
    seedingInProgress: true,
    seedingUntil: new Date(Math.max(mine, theirs)).toISOString(),
  });
}

/**
 * One batch of the demo load (1 to 21), in any order and up to three at once (P5). It keeps the
 * seeding flag alive for another lease first (Review Focus 3), then sorts the requests: a
 * `demo-done` mark means skip; a `demo-seed` entry without it means resume that request; neither
 * means create it, marking it as a seed before any event can reach triage. Created and resumed requests are filled in; a request gets its done
 * mark only after its fill fully succeeded, so a 429 or an error mid-fill is repaired by a rerun.
 * The batch gets its own done mark once every request in it has one.
 */
export async function loadDemoBatch(
  ctx: { accountId: string },
  payload: unknown,
  deps: Deps,
): Promise<DemoBatchResult> {
  await requireAdmin(deps);
  const all = demoDataset();
  const batches = demoBatches(all.length);
  const { batch } = userParse(BatchInputSchema, payload);
  if (batch > batches) throw new UserError(`Pick a batch from 1 to ${batches}.`);

  const setup = await deps.settings.setup();
  if (!setup.demo) throw new UserError('Create the demo project first.');
  const project = await deps.demo.project(setup.demo.projectKey);
  if (!project) throw new UserError('The demo project is missing. Create it first.');
  const issueType = demoIssueType(project);
  if (!issueType) throw new UserError('The demo project has no issue type to load requests into.');

  const now = deps.clock();
  const slice = batchSlice(all, batch);
  await renewLease(now, deps);

  const finished = await deps.marks.demoDone(slice.map((t) => t.seedId));
  const skipped = finished.size;
  let fresh: DemoTicket[] = [];
  const resumed: { ticket: DemoTicket; key: string }[] = [];
  for (const ticket of slice.filter((t) => !finished.has(t.seedId))) {
    const known = await deps.marks.demoSeed(ticket.seedId);
    if (known === null) fresh.push(ticket);
    else resumed.push({ ticket, key: known });
  }

  let keys: string[] = [];
  try {
    // A earlier run died between the bulk create and its mark writes: ask Jira which requests exist.
    const pending = await deps.marks.batchPending(batch);
    if (pending && fresh.length > 0) {
      const seeded = await deps.demo.seededKeys(project.key);
      const found = fresh.filter((t) => seeded.has(t.seedId));
      for (const ticket of found)
        resumed.push({ ticket, key: seeded.get(ticket.seedId) as string });
      fresh = fresh.filter((t) => !seeded.has(t.seedId));
      await deps.marks.setDemoSeeds(
        found.map((t): [string, string] => [t.seedId, seeded.get(t.seedId) as string]),
      );
    }
    // Resumed requests get their seed marks again: the run that made them may have died before it.
    await deps.marks.markSeeds(resumed.map((r) => r.key));
    if (fresh.length > 0) {
      await deps.marks.setBatchPending(batch, true);
      keys = await deps.demo.bulkCreate(
        project,
        issueType.id,
        fresh.map((t) => ({
          summary: t.summary,
          description: t.description,
          seed: { schemaVersion: SCHEMA_VERSION, id: t.seedId, historical: t.historical },
        })),
      );
      if (keys.length !== fresh.length) {
        throw new Error(`Jira created ${keys.length} of ${fresh.length} requests`);
      }
      // §18 item 9: the app's own marks go in before any event can reach triage. The mapping goes
      // first: it is what lets a rerun find these requests.
      await deps.marks.setDemoSeeds(
        fresh.map((t, i): [string, string] => [t.seedId, keys[i] as string]),
      );
      await deps.marks.markSeeds(keys);
    }
    if (pending || fresh.length > 0) await deps.marks.setBatchPending(batch, false);
    const work = [...resumed, ...fresh.map((ticket, i) => ({ ticket, key: keys[i] as string }))];
    await mapLimit(work, DEMO_CONCURRENCY, ({ ticket, key }) =>
      finishTicket(key, ticket, ctx.accountId, deps),
    );
  } catch (error) {
    if (error instanceof RateLimitError) {
      deps.log.warn('demo batch rate limited', {
        batch,
        created: keys.length,
        resumed: resumed.length,
        retryAfter: error.retryAfterSeconds,
      });
      return {
        batch,
        batches,
        created: keys.length,
        skipped,
        retryAfter: error.retryAfterSeconds,
      };
    }
    deps.log.warn('demo batch failed', {
      batch,
      created: keys.length,
      resumed: resumed.length,
      error: message(error),
    });
    throw error;
  }

  await deps.marks.setBatchDone(batch);
  // The stored counter is kept for the record; a parallel batch may overwrite it with a lower one,
  // which is why nothing reads it back.
  const { loaded } = await loadedCount(deps);
  const current = await deps.settings.setup();
  if (current.demo) {
    await deps.settings.saveSetup({ ...current, demo: { ...current.demo, loaded } });
  }
  deps.log.info('demo batch loaded', {
    batch,
    created: fresh.length,
    resumed: resumed.length,
    skipped,
  });
  return { batch, batches, created: fresh.length, skipped, retryAfter: null };
}

/**
 * Ends the load: the seeding flag goes off and the 6 open requests get live triage, as if a
 * customer had just raised them. Needs every batch done.
 */
export async function finishDemoLoad(ctx: { accountId: string }, deps: Deps): Promise<WizardState> {
  await requireAdmin(deps);
  const setup = await deps.settings.setup();
  if (!setup.demo) throw new UserError('Create the demo project first.');
  const { loaded, doneBatches } = await loadedCount(deps);
  if (doneBatches.length < demoBatches(demoDataset().length)) {
    throw new UserError(
      `Only ${loaded} of ${setup.demo.total} requests are loaded. Load every batch first.`,
    );
  }
  if (setup.demo.finishedAt === null) {
    // Seeding goes off first, or queueTriage would refuse. finishedAt is set last, so a failure
    // midway can be retried; a request queued twice is deduped by the pending window.
    await deps.settings.saveSetup({ ...setup, seedingInProgress: false, seedingUntil: null });
    let queued = 0;
    for (const ticket of demoDataset().filter((t) => !t.closed)) {
      const key = await deps.marks.demoSeed(ticket.seedId);
      if (key && (await queueTriage(key, 'created', deps, ctx.accountId))) queued += 1;
    }
    const current = await deps.settings.setup();
    if (current.demo) {
      await deps.settings.saveSetup({
        ...current,
        demo: { ...current.demo, finishedAt: deps.clock().toISOString() },
      });
    }
    deps.log.info('demo load finished', { queued });
  }
  return readState(deps);
}

/**
 * The products and lots always go to the SQL registry, as the app, so the Lots tab has product
 * names even if Assets reads fail later. Assets is tried after, as the user; any failure keeps SQL.
 */
export async function setupDevices(_ctx: { accountId: string }, deps: Deps): Promise<WizardState> {
  await requireAdmin(deps);
  await deps.devices.install(CORVANE_DEVICES);
  let devices: NonNullable<Setup['devices']>;
  try {
    devices = { registry: 'assets', ...(await deps.demo.installAssets(CORVANE_DEVICES)) };
  } catch (error) {
    devices = { registry: 'sql', reason: message(error) };
    deps.log.warn('assets setup failed, using the SQL registry', { reason: devices.reason });
  }
  await deps.settings.saveSetup({ ...(await deps.settings.setup()), devices });
  deps.log.info('devices set up', { registry: devices.registry });
  return readState(deps);
}

/**
 * R17: takes the gate off the demo project first (an error stops everything), deletes the project
 * as the user, then every row and key Nightround holds for it. The Assets schema stays.
 */
export async function removeDemoData(
  _ctx: { accountId: string },
  deps: Deps,
): Promise<WizardState> {
  await requireAdmin(deps);
  const key = DEMO_PROJECT.key;
  // setup.demo is set only by createDemoProject, which refuses an existing CORV: without it the
  // project is not Nightround's to delete.
  if (!(await deps.settings.setup()).demo) {
    throw new UserError(
      `Nightround did not create project ${key}, so it will not remove it. Remove it in Jira if you need to.`,
    );
  }
  const exists = (await deps.demo.project(key)) !== null;
  if (exists) {
    // A fresh read from Jira, not the stored record.
    if ((await gateStatus(key, deps)).state !== 'not-gated') {
      const { errors } = await changeGate(key, 'remove', deps);
      if (errors.length > 0) {
        throw new UserError(
          `Could not take the gate off ${key}, so nothing was deleted. ${errors[0]}`,
        );
      }
    }
    await deps.demo.deleteProject(key);
  }
  const removed = {
    scans: await deps.scans.deleteProject(key),
    findings: await deps.findings.deleteProject(key),
    lots: await deps.lotIndex.deleteProject(key),
    determinations: await deps.determinations.deleteProject(key),
    reportability: await deps.reportability.deleteProject(key),
    keys: await deps.marks.clearProject(key),
  };
  await deps.devices.clear(CORVANE_DEVICES);
  const settings = await deps.settings.settings();
  await deps.settings.saveSettings({
    ...settings,
    protectedProjects: settings.protectedProjects.filter((k) => k !== key),
  });
  const setup = await deps.settings.setup();
  // A failed Assets install may have left part of a schema, so any device setup counts.
  const devicesSetUp = setup.devices !== null;
  await deps.settings.saveSetup({
    ...setup,
    seedingInProgress: false,
    seedingUntil: null,
    demo: null,
    devices: null,
  });
  deps.log.info('demo data removed', { projectKey: key, projectDeleted: exists, ...removed });
  const state = await readState(deps);
  return devicesSetUp
    ? {
        ...state,
        note: 'The Assets schema stays in Jira Assets. Delete it there if you do not want it.',
      }
    : state;
}
