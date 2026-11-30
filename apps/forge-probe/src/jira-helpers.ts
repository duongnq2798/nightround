import { route } from '@forge/api';
import {
  DeterminationPropertySchema,
  type Outcome,
  PROPERTY_KEYS,
  SCHEMA_VERSION,
  SeedPropertySchema,
} from '@nightround/contract';
import { hashRecord } from '@nightround/contract/hash';
import { field, type Jira, list, ok, type Reply } from './http';

export const DETERMINATION_KEY = PROPERTY_KEYS.determination;
export const TRIAGE_KEY = PROPERTY_KEYS.triage;
export const SEED_KEY = PROPERTY_KEYS.seed;

export interface Transition {
  id: string;
  name: string;
  to: { name: string; statusCategory: { key: string } };
}

/** A determination property that passes the contract schema, shaped as Plan 3's writer will write it. */
export function determinationValue(outcome: Outcome) {
  const base = {
    schemaVersion: SCHEMA_VERSION,
    outcome,
    path: 'reviewer',
    decidedBy: 'nightround-probe',
    decidedAt: new Date().toISOString(),
    recordId: `probe-${Date.now()}`,
  };
  return DeterminationPropertySchema.parse({ ...base, hash: hashRecord(base) });
}

export function seedValue(id: string) {
  return SeedPropertySchema.parse({ schemaVersion: SCHEMA_VERSION, id, historical: false });
}

export async function projectInfo(jira: Jira, projectKey: string) {
  const body = ok<unknown>(
    await jira.request(route`/rest/api/3/project/${projectKey}`),
    `project ${projectKey}`,
  );
  const issueTypes = list(field(body, 'issueTypes'))
    .filter((t) => field(t, 'subtask') !== true)
    .map((t) => ({ id: String(field(t, 'id')), name: String(field(t, 'name')) }));
  return {
    id: String(field(body, 'id')),
    key: projectKey,
    style: field(body, 'style'),
    simplified: field(body, 'simplified'),
    projectTypeKey: field(body, 'projectTypeKey'),
    issueTypes,
  };
}

export async function createIssue(
  jira: Jira,
  projectKey: string,
  summary: string,
  properties: { key: string; value: unknown }[] = [],
): Promise<{ key: string; id: string }> {
  const project = await projectInfo(jira, projectKey);
  const issueType = project.issueTypes[0];
  if (!issueType) throw new Error(`Project ${projectKey} has no standard issue type`);
  const body = ok<{ key: string; id: string }>(
    await jira.request(route`/rest/api/3/issue`, {
      method: 'POST',
      body: {
        fields: { project: { key: projectKey }, issuetype: { id: issueType.id }, summary },
        properties,
      },
    }),
    `create issue in ${projectKey}`,
  );
  return { key: body.key, id: body.id };
}

export async function setProperty(
  jira: Jira,
  issueKey: string,
  propertyKey: string,
  value: unknown,
): Promise<void> {
  ok(
    await jira.request(route`/rest/api/3/issue/${issueKey}/properties/${propertyKey}`, {
      method: 'PUT',
      body: value,
    }),
    `set ${propertyKey} on ${issueKey}`,
  );
}

export async function deleteProperty(jira: Jira, issueKey: string, propertyKey: string) {
  const reply = await jira.request(route`/rest/api/3/issue/${issueKey}/properties/${propertyKey}`, {
    method: 'DELETE',
  });
  if (reply.status !== 404) ok(reply, `delete ${propertyKey} on ${issueKey}`);
}

export async function getProperty(jira: Jira, issueKey: string, propertyKey: string) {
  const reply = await jira.request(route`/rest/api/3/issue/${issueKey}/properties/${propertyKey}`);
  if (reply.status === 404) return null;
  return field(ok(reply, `get ${propertyKey} on ${issueKey}`), 'value');
}

export async function transitionsOf(jira: Jira, issueKey: string): Promise<Transition[]> {
  const body = ok<{ transitions: Transition[] }>(
    await jira.request(route`/rest/api/3/issue/${issueKey}/transitions`),
    `transitions of ${issueKey}`,
  );
  return body.transitions;
}

export function doTransition(
  jira: Jira,
  issueKey: string,
  transitionId: string,
  fields?: Record<string, unknown>,
): Promise<Reply> {
  return jira.request(route`/rest/api/3/issue/${issueKey}/transitions`, {
    method: 'POST',
    body: { transition: { id: transitionId }, ...(fields ? { fields } : {}) },
  });
}

export async function statusOf(jira: Jira, issueKey: string): Promise<string> {
  const body = ok<unknown>(
    await jira.request(route`/rest/api/3/issue/${issueKey}?fields=status`),
    `status of ${issueKey}`,
  );
  return String(field(body, 'fields', 'status', 'name'));
}

/** Jira's error text from an ErrorCollection body. */
export function errorText(body: unknown): string {
  const messages = list(field(body, 'errorMessages')).map(String);
  const errors = field(body, 'errors');
  const fieldErrors = errors && typeof errors === 'object' ? Object.values(errors).map(String) : [];
  return [...messages, ...fieldErrors].join(' | ');
}
