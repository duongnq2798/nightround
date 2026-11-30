import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { field } from './http';

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;

function issueKeyOf(payload: { issueKey?: unknown }): string {
  const key = typeof payload.issueKey === 'string' ? payload.issueKey.trim().toUpperCase() : '';
  if (!ISSUE_KEY.test(key)) throw new Error('issueKey must look like NRPB-1');
  return key;
}

/** Reads one issue and its determination with the caller's permissions. */
export async function readIssueAsUser(issueKey: string) {
  const user = api.asUser();
  const headers = { Accept: 'application/json' };
  const issue = await user.requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,status`, {
    headers,
  });
  if (!issue.ok) return { issueKey, error: `Jira returned ${issue.status}` };
  const body: unknown = await issue.json();
  const property = await user.requestJira(
    route`/rest/api/3/issue/${issueKey}/properties/nightround-determination`,
    { headers },
  );
  const outcome = property.ok ? field(await property.json(), 'value', 'outcome') : null;
  return {
    issueKey,
    summary: field(body, 'fields', 'summary'),
    status: field(body, 'fields', 'status', 'name'),
    determinationOutcome: typeof outcome === 'string' ? outcome : 'NONE',
  };
}

export async function getIssueAction(payload: { issueKey?: unknown }) {
  const issueKey = issueKeyOf(payload);
  const result = await readIssueAsUser(issueKey);
  await kvs.set('last:action:probe-get-issue', { at: new Date().toISOString(), result });
  return result;
}

export async function echoDeterminationAction(payload: { issueKey?: unknown }) {
  const issueKey = issueKeyOf(payload);
  const result = await readIssueAsUser(issueKey);
  await kvs.set('last:action:probe-echo-determination', { at: new Date().toISOString(), result });
  if ('error' in result) return { errors: [{ message: String(result.error) }] };
  return { outcome: result.determinationOutcome };
}
