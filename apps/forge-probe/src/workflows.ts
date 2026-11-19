import { route } from '@forge/api';
import { field, type Jira, list, ok } from './http';
import { projectInfo } from './jira-helpers';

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
