import { z } from 'zod';
import type {
  AdminState,
  BlockCheck,
  GateChange,
  ProjectGate,
  UserOption,
  WorkflowGate,
} from '../api-types';
import { llmEnabled, utcDay } from '../domain/budget';
import { GATE_MARKER } from '../domain/copy';
import {
  gateRule,
  gateStatusFrom,
  gateTargets,
  summarizeWorkflows,
  updatePayload,
  type WorkflowBundle,
} from '../domain/gate';
import { EVAL_SETS } from '../domain/jobs';
import { normalizeRegimes, REGIMES } from '../domain/reporting';
import { PROJECT_KEY_RE, SCAN_WINDOWS } from '../domain/settings';
import type { Deps, ProjectInfo } from '../ports';
import { UserError, userParse } from './errors';

/** The S2 block check walks at most this many statuses. */
export const MAX_WALK_STEPS = 8;

const message = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 300);

export async function requireAdmin(deps: Deps) {
  if (!(await deps.gates.callerIsAdmin())) {
    throw new UserError('Only Jira admins can change the Nightround setup.');
  }
}

export async function getAdminState(deps: Deps): Promise<AdminState> {
  await requireAdmin(deps);
  const settings = await deps.settings.settings();
  const reviewers = await Promise.all(
    settings.reviewers.map(async (accountId) => ({
      accountId,
      displayName: await deps.issues.displayName(accountId),
    })),
  );
  return {
    settings: {
      protectedProjects: settings.protectedProjects,
      reviewers,
      dailyLlmCap: settings.dailyLlmCap,
      scanWindowDays: settings.scanWindowDays,
      lotThreshold: settings.lotThreshold,
      reportingRegimes: settings.reportingRegimes,
    },
    llm: {
      enabled: llmEnabled(deps.llm.flag()),
      usedToday: await deps.usage.callsOn(utcDay(deps.clock())),
      cap: settings.dailyLlmCap,
      model: await deps.llm.model(),
    },
    development: deps.app.info().environmentType === 'DEVELOPMENT',
    gates: await deps.settings.gates(),
  };
}

const REPORTING_REGIMES_PROBLEM = 'Choose the reporting regimes: FDA, EU MDR or both.';

const SettingsInputSchema = z.object({
  protectedProjects: z
    .array(
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(PROJECT_KEY_RE, 'A project key is 2 to 10 capital letters, digits or underscores.'),
    )
    .max(20),
  reviewers: z.array(z.string().min(1).max(128)).max(100),
  dailyLlmCap: z.number().int().min(0).max(10000),
  // Optional, so a save from a form without them keeps what was saved.
  scanWindowDays: z.literal(SCAN_WINDOWS, 'Choose a window of 30, 90 or 365 days.').optional(),
  lotThreshold: z
    .number('The lot threshold is a whole number from 1 to 50.')
    .int('The lot threshold is a whole number from 1 to 50.')
    .min(1, 'The lot threshold is a whole number from 1 to 50.')
    .max(50, 'The lot threshold is a whole number from 1 to 50.')
    .optional(),
  reportingRegimes: z
    .array(z.enum(REGIMES, REPORTING_REGIMES_PROBLEM), REPORTING_REGIMES_PROBLEM)
    .min(1, REPORTING_REGIMES_PROBLEM)
    .optional(),
});

/** Spec §6.3: the reviewer list defaults to the person saving the setup. */
export async function saveSettings(
  ctx: { accountId: string },
  input: unknown,
  deps: Deps,
): Promise<AdminState> {
  await requireAdmin(deps);
  const parsed = userParse(SettingsInputSchema, input);
  const projects = [...new Set(parsed.protectedProjects)];
  for (const key of projects) {
    if (!(await deps.gates.project(key))) throw new UserError(`Project ${key} was not found.`);
  }
  // Final review I4: Jira keeps refusing Resolve on a gated project after it stops being protected,
  // while the panel no longer records determinations there.
  const [current, gates] = await Promise.all([deps.settings.settings(), deps.settings.gates()]);
  for (const key of current.protectedProjects) {
    const state = gates[key]?.state ?? 'not-gated';
    if (!projects.includes(key) && state !== 'not-gated') {
      throw new UserError(
        `Remove the gate from ${key} before you stop protecting it. If it was removed in Jira, read the gate status first.`,
      );
    }
  }
  const reviewers = [...new Set(parsed.reviewers)];
  await deps.settings.saveSettings({
    ...current,
    protectedProjects: projects,
    reviewers: reviewers.length > 0 ? reviewers : [ctx.accountId],
    dailyLlmCap: parsed.dailyLlmCap,
    scanWindowDays: parsed.scanWindowDays ?? current.scanWindowDays,
    lotThreshold: parsed.lotThreshold ?? current.lotThreshold,
    reportingRegimes: parsed.reportingRegimes
      ? normalizeRegimes(parsed.reportingRegimes)
      : current.reportingRegimes,
  });
  deps.log.info('settings saved', { projects: projects.length, reviewers: reviewers.length });
  return getAdminState(deps);
}

export async function findUsers(query: string, deps: Deps): Promise<UserOption[]> {
  await requireAdmin(deps);
  const trimmed = String(query ?? '').trim();
  if (trimmed.length < 2) return [];
  return (await deps.issues.findUsers(trimmed)).slice(0, 10);
}

async function readGate(
  projectKey: string,
  deps: Deps,
): Promise<{ project: ProjectInfo; bundle: WorkflowBundle; summary: WorkflowGate[] }> {
  const project = await deps.gates.project(projectKey);
  if (!project) throw new UserError(`Project ${projectKey} was not found.`);
  const bundle = await deps.gates.workflows(project);
  const usage = new Map(
    await Promise.all(
      bundle.workflows.map(
        async (wf) => [String(wf.id), await deps.gates.usage(String(wf.id), project)] as const,
      ),
    ),
  );
  return { project, bundle, summary: summarizeWorkflows(bundle, usage) };
}

async function recordStatus(
  project: ProjectInfo,
  summary: WorkflowGate[],
  deps: Deps,
): Promise<ProjectGate> {
  const checkedAt = deps.clock().toISOString();
  const { state, notGatedIssueTypeIds } = gateStatusFrom(summary);
  await deps.settings.saveGate(project.key, { state, notGatedIssueTypeIds, checkedAt });
  return {
    projectKey: project.key,
    state,
    workflows: summary,
    issueTypes: project.issueTypes,
    checkedAt,
  };
}

export async function gateStatus(projectKey: string, deps: Deps): Promise<ProjectGate> {
  await requireAdmin(deps);
  const { project, summary } = await readGate(projectKey, deps);
  return recordStatus(project, summary, deps);
}

/**
 * Spec §6.3 step 4: attach puts the gate on every Done transition of the project's editable,
 * unshared workflows; remove takes it off every editable workflow that has it.
 */
export async function changeGate(
  projectKey: string,
  mode: 'attach' | 'remove',
  deps: Deps,
): Promise<GateChange> {
  await requireAdmin(deps);
  const { bundle, summary } = await readGate(projectKey, deps);
  const targets = gateTargets(bundle, summary, mode);
  const targetIds = new Set(targets.map((wf) => String(wf.id)));
  const skipped = summary
    .filter((w) => !targetIds.has(w.id))
    .map((w) => ({ name: w.name, state: w.state }));
  let errors: string[] = [];
  if (targets.length > 0) {
    const { appId, environmentId } = deps.app.info();
    const rule = mode === 'attach' ? gateRule(appId, environmentId) : null;
    errors = (await deps.gates.apply(updatePayload(bundle, targets, rule))).errors;
  }
  const after = await readGate(projectKey, deps);
  const status = await recordStatus(after.project, after.summary, deps);
  deps.log.info(`gate ${mode}`, { projectKey, workflows: targets.length, errors: errors.length });
  return {
    projectKey,
    changed: errors.length === 0 ? targets.map((wf) => String(wf.name)) : [],
    skipped,
    errors,
    status,
  };
}

/**
 * The S2 block check on a test issue of one workflow: every Done transition the walk reaches,
 * "Cancel request" included, must be refused by the gate; then a determination lets it through.
 * The test issue is marked as a historical seed and deleted at the end.
 */
export async function checkGate(
  projectKey: string,
  workflowId: string,
  deps: Deps,
): Promise<BlockCheck> {
  await requireAdmin(deps);
  const { project, summary } = await readGate(projectKey, deps);
  const workflow = summary.find((w) => w.id === workflowId);
  if (!workflow) throw new UserError('That workflow is not used by this project.');
  const issueTypeId = workflow.issueTypeIds[0];
  if (!issueTypeId) throw new UserError('No issue type of this project uses that workflow.');
  const result: BlockCheck = {
    projectKey,
    workflowId,
    workflowName: workflow.name,
    issueTypeId,
    issueKey: null,
    attempts: [],
    leaked: false,
    passedWithDetermination: null,
    deleted: false,
    error: null,
  };
  const ok = (status: number) => status >= 200 && status < 300;
  try {
    const key = await deps.gates.createTestIssue(project, issueTypeId);
    result.issueKey = key;
    // Final review C1: the seed property alone is not trusted. The created event reaches triage
    // seconds later, after this mark.
    await deps.marks.markSeed(key);
    const visited = new Set<string>();
    for (let step = 0; step < MAX_WALK_STEPS && !result.leaked; step++) {
      const from = await deps.gates.statusOf(key);
      visited.add(from);
      const options = await deps.gates.transitionsOf(key);
      for (const option of options.filter((o) => o.toCategory === 'done')) {
        const reply = await deps.gates.tryTransition(key, option.id);
        result.attempts.push({
          from,
          transition: option.name,
          to: option.toName,
          httpStatus: reply.status,
          blockedByGate: reply.message.includes(GATE_MARKER),
          message: reply.message.slice(0, 300),
        });
        if (ok(reply.status)) {
          result.leaked = true;
          break;
        }
      }
      const next = options.find((o) => o.toCategory !== 'done' && !visited.has(o.toName));
      if (!next || result.leaked) break;
      await deps.gates.move(key, next.id);
    }
    if (!result.leaked) {
      const done = (await deps.gates.transitionsOf(key)).find((o) => o.toCategory === 'done');
      if (done) {
        await deps.gates.setTestDetermination(key);
        result.passedWithDetermination = ok((await deps.gates.tryTransition(key, done.id)).status);
      }
    }
  } catch (error) {
    result.error = message(error);
  } finally {
    if (result.issueKey) {
      result.deleted = await deps.gates.deleteIssue(result.issueKey).catch(() => false);
      // A test request that could not be deleted stays a seed, so the safety net leaves it alone.
      if (result.deleted) await deps.marks.clearSeed(result.issueKey).catch(() => undefined);
    }
  }
  deps.log.info('gate check', {
    projectKey,
    workflowId,
    attempts: result.attempts.length,
    leaked: result.leaked,
  });
  return result;
}

/** Ruling R9: the live LLM measurement, development only. */
export async function startEval(
  set: unknown,
  ctx: { accountId: string },
  deps: Deps,
): Promise<{ runId: string }> {
  await requireAdmin(deps);
  const which = userParse(z.enum(EVAL_SETS), set);
  if (deps.app.info().environmentType !== 'DEVELOPMENT') {
    throw new UserError('Measurement runs only in the development environment.');
  }
  if (!llmEnabled(deps.llm.flag())) {
    throw new UserError('The LLM is switched off (NIGHTROUND_LLM_ENABLED).');
  }
  const runId = deps.ids();
  await deps.queue.pushEval({ runId, set: which, startedBy: ctx.accountId });
  return { runId };
}

export async function evalReports(deps: Deps) {
  await requireAdmin(deps);
  return deps.reports.list();
}
