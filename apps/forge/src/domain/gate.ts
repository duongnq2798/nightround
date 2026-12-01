import type { GateState, WorkflowGate } from '../api-types';
import { field, type Json, list } from './json';

export const GATE_MODULE_KEY = 'nightround-gate';

/** The reply of POST /rest/api/3/workflows for a project's issue types. */
export interface WorkflowBundle {
  statuses: Json[];
  workflows: Json[];
}

export interface WorkflowUsage {
  /** Projects other than this one that use the workflow; null when Jira did not say. */
  otherProjects: number | null;
  /** This project's issue types that use the workflow. */
  issueTypeIds: string[];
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
const STATUS_FIELDS = ['id', 'name', 'statusCategory', 'statusReference', 'description'];

function pick(source: Json, keys: string[]): Json {
  const out: Json = {};
  for (const key of keys) if (source[key] !== undefined) out[key] = source[key];
  return out;
}

export function statusLookup(bundle: WorkflowBundle) {
  const category = new Map<string, string>();
  for (const status of bundle.statuses) {
    category.set(String(status.statusReference), String(status.statusCategory));
  }
  return { category };
}

/** True for a validator rule that points at this app's `nightround-gate` module. */
export const isGateRule = (rule: unknown) =>
  String(field(rule, 'parameters', 'key') ?? '').endsWith(`/${GATE_MODULE_KEY}`);

/** Spec §6.3 step 4, the rule shape S2 proved (variant a). */
export function gateRule(appId: string, environmentId: string): Json {
  return {
    ruleKey: 'forge:expression-validator',
    parameters: {
      key: `ari:cloud:ecosystem::extension/${appId}/${environmentId}/static/${GATE_MODULE_KEY}`,
      config: '{}',
      disabled: 'false',
      tag: '',
    },
  };
}

/** Jira refuses to update the system workflow `jira` and workflows marked not editable (S2). */
export const isEditable = (workflow: Json) =>
  workflow.isEditable !== false && workflow.name !== 'jira';

const intoDone = (bundle: WorkflowBundle, transition: unknown) =>
  statusLookup(bundle).category.get(String(field(transition, 'toStatusReference'))) === 'DONE';

export function summarizeWorkflows(
  bundle: WorkflowBundle,
  usage: Map<string, WorkflowUsage>,
): WorkflowGate[] {
  return bundle.workflows.map((workflow) => {
    const id = String(workflow.id);
    const use = usage.get(id) ?? { otherProjects: null, issueTypeIds: [] };
    const done = list(workflow.transitions).filter((t) => intoDone(bundle, t));
    const gated = done.filter((t) => list(field(t, 'validators')).some(isGateRule)).length;
    let state: WorkflowGate['state'];
    if (!isEditable(workflow)) state = 'not-editable';
    else if (use.otherProjects === null || use.otherProjects > 0) state = 'shared';
    else if (gated === done.length) state = 'gated';
    else state = gated === 0 ? 'not-gated' : 'partly-gated';
    return {
      id,
      name: String(workflow.name),
      state,
      doneTransitions: done.length,
      gatedTransitions: gated,
      issueTypeIds: use.issueTypeIds,
    };
  });
}

/**
 * Attach: editable workflows no other project uses (spec §6.3 step 4). Remove: every editable
 * workflow that carries the gate, shared or not, so Remove gate always undoes an attach.
 */
export function gateTargets(
  bundle: WorkflowBundle,
  summary: WorkflowGate[],
  mode: 'attach' | 'remove',
): Json[] {
  const ids = new Set(
    summary
      .filter((w) =>
        mode === 'attach'
          ? w.state !== 'not-editable' && w.state !== 'shared'
          : w.state !== 'not-editable' && w.gatedTransitions > 0,
      )
      .map((w) => w.id),
  );
  return bundle.workflows.filter((w) => ids.has(String(w.id)));
}

/** The workflow's transitions with the gate on every transition into a Done status (none for null). */
export function regate(bundle: WorkflowBundle, workflow: Json, rule: Json | null): Json[] {
  return list(workflow.transitions).map((raw) => {
    const transition: Json = { ...(raw as Json) };
    const kept = list(transition.validators).filter((v) => !isGateRule(v));
    transition.validators = rule && intoDone(bundle, transition) ? [...kept, rule] : kept;
    return transition;
  });
}

export function updatePayload(bundle: WorkflowBundle, workflows: Json[], rule: Json | null): Json {
  const updated: Json[] = workflows.map((wf) => ({
    ...pick(wf, WORKFLOW_UPDATE_FIELDS),
    transitions: regate(bundle, wf, rule),
  }));
  const used = new Set(
    updated.flatMap((wf) => list(wf.statuses).map((s) => String(field(s, 'statusReference')))),
  );
  const statuses = bundle.statuses
    .filter((s) => used.has(String(s.statusReference)))
    .map((s) => pick(s, STATUS_FIELDS));
  return { statuses, workflows: updated };
}

/** The project's gate state for the panel (spec §9): which issue types the gate does not cover. */
export function gateStatusFrom(workflows: WorkflowGate[]): {
  state: GateState;
  notGatedIssueTypeIds: string[];
} {
  const notGated = workflows.filter((w) => w.state !== 'gated');
  const anyGate = workflows.some((w) => w.state === 'gated' || w.state === 'partly-gated');
  const state: GateState =
    workflows.length > 0 && notGated.length === 0
      ? 'gated'
      : anyGate
        ? 'partly-gated'
        : 'not-gated';
  return { state, notGatedIssueTypeIds: notGated.flatMap((w) => w.issueTypeIds) };
}
