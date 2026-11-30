import { randomUUID } from 'node:crypto';
import { getAppContext, route } from '@forge/api';
import { field, type Jira, list, ok } from './http';
import { projectInfo } from './jira-helpers';
import { sleep } from './op';

export type Json = Record<string, unknown>;

export interface WorkflowBundle {
  statuses: Json[];
  workflows: Json[];
}

/** Bulk-reads every workflow the project's issue types use, with the statuses they reference. */
export async function readProjectWorkflows(
  jira: Jira,
  projectKey: string,
): Promise<WorkflowBundle> {
  const project = await projectInfo(jira, projectKey);
  const body = ok<unknown>(
    await jira.request(route`/rest/api/3/workflows`, {
      method: 'POST',
      body: {
        projectAndIssueTypes: project.issueTypes.map((t) => ({
          projectId: project.id,
          issueTypeId: t.id,
        })),
      },
    }),
    `read workflows of ${projectKey}`,
  );
  return {
    statuses: list(field(body, 'statuses')) as Json[],
    workflows: list(field(body, 'workflows')) as Json[],
  };
}

export function statusLookup(bundle: WorkflowBundle) {
  const category = new Map<string, string>();
  const name = new Map<string, string>();
  for (const status of bundle.statuses) {
    const reference = String(status.statusReference);
    category.set(reference, String(status.statusCategory));
    name.set(reference, String(status.name));
  }
  return { category, name };
}

/** True for a validator rule that points at this app's `probe-gate` module. */
export const isGateRule = (rule: unknown) =>
  String(field(rule, 'parameters', 'key') ?? '').endsWith('/probe-gate');

export function summarize(bundle: WorkflowBundle) {
  const { category, name } = statusLookup(bundle);
  return bundle.workflows.map((wf) => ({
    id: wf.id,
    name: wf.name,
    scope: field(wf, 'scope', 'type'),
    transitions: list(wf.transitions).map((t) => {
      const to = String(field(t, 'toStatusReference'));
      const validators = list(field(t, 'validators'));
      return {
        id: field(t, 'id'),
        name: field(t, 'name'),
        type: field(t, 'type'),
        to: name.get(to) ?? to,
        toCategory: category.get(to) ?? 'UNKNOWN',
        validators: validators.length,
        gated: validators.some(isGateRule),
      };
    }),
  }));
}

const WORKFLOW_UPDATE_FIELDS = [
  'id',
  'version',
  'statuses',
  'transitions',
  'description',
  'startPointLayout',
  'loopedTransitionContainerLayout',
];
const WORKFLOW_CREATE_FIELDS = [
  'statuses',
  'transitions',
  'description',
  'startPointLayout',
  'loopedTransitionContainerLayout',
];
const STATUS_FIELDS = ['id', 'name', 'statusCategory', 'statusReference', 'description'];

export function pick(source: Json, keys: string[]): Json {
  const out: Json = {};
  for (const key of keys) if (source[key] !== undefined) out[key] = source[key];
  return out;
}

/**
 * The validator rule for this app's `probe-gate` module. Variant a is the shape that
 * GET /workflows/capabilities documents; b adds a fresh rule id; c sends only the key.
 * `override` sends a rule exactly as given, to try other shapes without a redeploy.
 */
export function gateRule(variant: string, override?: unknown): Json {
  if (override && typeof override === 'object') return override as Json;
  const context = getAppContext();
  const key = `ari:cloud:ecosystem::extension/${context.appAri.appId}/${context.environmentAri.environmentId}/static/probe-gate`;
  if (variant === 'c') return { ruleKey: 'forge:expression-validator', parameters: { key } };
  const parameters: Json = { key, config: '{}', disabled: 'false', tag: '' };
  if (variant === 'b') parameters.id = randomUUID();
  return { ruleKey: 'forge:expression-validator', parameters };
}

/** Transitions with the gate on every transition into a Done-category status (none when rule is null). */
export function regate(
  bundle: WorkflowBundle,
  workflow: Json,
  rule: Json | null,
  strip: string[],
): Json[] {
  const { category } = statusLookup(bundle);
  return list(workflow.transitions).map((raw) => {
    const transition: Json = { ...(raw as Json) };
    for (const name of strip) delete transition[name];
    const kept = list(transition.validators).filter((v) => !isGateRule(v));
    const intoDone = category.get(String(transition.toStatusReference)) === 'DONE';
    transition.validators = rule && intoDone ? [...kept, rule] : kept;
    return transition;
  });
}

export function statusesFor(bundle: WorkflowBundle, workflows: Json[]): Json[] {
  const used = new Set(
    workflows.flatMap((wf) => list(wf.statuses).map((s) => String(field(s, 'statusReference')))),
  );
  return bundle.statuses
    .filter((s) => used.has(String(s.statusReference)))
    .map((s) => pick(s, STATUS_FIELDS));
}

export function updatePayload(bundle: WorkflowBundle, rule: Json | null, strip: string[]): Json {
  const workflows = bundle.workflows.map((wf) => ({
    ...pick(wf, WORKFLOW_UPDATE_FIELDS),
    transitions: regate(bundle, wf, rule, strip),
  }));
  return { statuses: statusesFor(bundle, workflows), workflows };
}

export function createPayload(
  bundle: WorkflowBundle,
  source: Json,
  name: string,
  rule: Json,
  strip: string[],
): Json {
  const workflow = {
    ...pick(source, WORKFLOW_CREATE_FIELDS),
    name,
    transitions: regate(bundle, source, rule, strip),
  };
  return {
    scope: { type: 'GLOBAL' },
    statuses: statusesFor(bundle, [workflow]),
    workflows: [workflow],
  };
}

export async function waitForTask(jira: Jira, taskId: string) {
  for (let i = 0; i < 15; i++) {
    const reply = await jira.request(route`/rest/api/3/task/${taskId}`);
    const status = field(reply.body, 'status');
    if (status !== 'ENQUEUED' && status !== 'RUNNING') {
      return { status, result: field(reply.body, 'result') };
    }
    await sleep(2000);
  }
  return { status: 'STILL_RUNNING' };
}

/** Validates the payload, then applies it unless validation reports an ERROR or dryRun is set. */
export async function validateThenApply(
  jira: Jira,
  kind: 'create' | 'update',
  payload: Json,
  dryRun: boolean,
) {
  const body = { payload, validationOptions: { levels: ['ERROR', 'WARNING'] } };
  const validation =
    kind === 'update'
      ? await jira.request(route`/rest/api/3/workflows/update/validation`, { method: 'POST', body })
      : await jira.request(route`/rest/api/3/workflows/create/validation`, {
          method: 'POST',
          body,
        });
  const errors = list(field(validation.body, 'errors'));
  const blocking = errors.filter((e) => field(e, 'level') === 'ERROR');
  const validationRecord = {
    status: validation.status,
    errors: validation.status === 200 ? errors : validation.body,
  };
  if (validation.status !== 200 || blocking.length > 0 || dryRun) {
    return { validation: validationRecord, applied: null };
  }
  const applied =
    kind === 'update'
      ? await jira.request(route`/rest/api/3/workflows/update`, { method: 'POST', body: payload })
      : await jira.request(route`/rest/api/3/workflows/create`, { method: 'POST', body: payload });
  const taskId = field(applied.body, 'taskId');
  return {
    validation: validationRecord,
    applied: {
      status: applied.status,
      ruleUpdateErrors: field(applied.body, 'workflows', 0, 'ruleUpdateErrors') ?? null,
      error: applied.status >= 300 ? applied.body : undefined,
      task: typeof taskId === 'string' ? await waitForTask(jira, taskId) : null,
    },
  };
}
