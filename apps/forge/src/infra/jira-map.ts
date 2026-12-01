import { PROPERTY_KEYS } from '@nightround/contract';
import type { UserOption } from '../api-types';
import { documentText } from '../domain/adf';
import type { IssueComment, IssueSnapshot } from '../domain/content';
import type { WorkflowUsage } from '../domain/gate';
import { field, list } from '../domain/json';
import { NOTE_TEXT_RE } from '../domain/note';
import type { Page } from '../domain/pages';
import type { TransitionOption } from '../domain/safety-net';
import type { ProjectInfo } from '../ports';

/** The comment property that marks Nightround's own notes, so triage never reads them. */
export const NOTE_PROPERTY = 'nightround-note';

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));

/** Jira's error text from an ErrorCollection body; empty for any other body. */
export function errorText(body: unknown): string {
  const messages = list(field(body, 'errorMessages')).map(String);
  const errors = field(body, 'errors');
  const fieldErrors = errors && typeof errors === 'object' ? Object.values(errors).map(String) : [];
  return [...messages, ...fieldErrors].join(' | ');
}

/** Spec §9: wait as long as Retry-After says; 30 s when it says nothing usable; 15 min at most. */
export function retryAfterSeconds(header: string | null | undefined): number {
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(Math.ceil(seconds), 900) : 30;
}

/** GET /rest/api/3/issue/{key}?fields=…&properties=… plus the comments read separately. */
export function snapshotFrom(issue: unknown, comments: IssueComment[]): IssueSnapshot {
  const fields = field(issue, 'fields');
  const property = (key: string) => field(issue, 'properties', key) ?? null;
  return {
    key: text(field(issue, 'key')),
    projectKey: text(field(fields, 'project', 'key')),
    issueTypeId: text(field(fields, 'issuetype', 'id')),
    created: text(field(fields, 'created')),
    status: {
      name: text(field(fields, 'status', 'name')),
      category: text(field(fields, 'status', 'statusCategory', 'key')),
    },
    summary: text(field(fields, 'summary')),
    description: documentText(field(fields, 'description')),
    comments,
    properties: {
      triage: property(PROPERTY_KEYS.triage),
      determination: property(PROPERTY_KEYS.determination),
      seed: property(PROPERTY_KEYS.seed),
    },
  };
}

export function commentFrom(raw: unknown): IssueComment {
  const body = documentText(field(raw, 'body'));
  const marked = list(field(raw, 'properties')).some((p) => field(p, 'key') === NOTE_PROPERTY);
  return {
    id: text(field(raw, 'id')),
    text: body,
    created: text(field(raw, 'created')),
    // Review Focus 4: anyone who can comment can set the property. It counts when an app account
    // wrote the comment, or when the whole text is one of Nightround's own notes (a bulk reopen
    // is written as the user); a forged property on any other text is read like any comment.
    nightround:
      marked && (field(raw, 'author', 'accountType') === 'app' || NOTE_TEXT_RE.test(body.trim())),
  };
}

/** One page of GET /rest/api/3/issue/{key}/comment?expand=properties. */
export function commentPage(body: unknown): Page<IssueComment> {
  return {
    values: list(field(body, 'comments')).map(commentFrom),
    total: Number(field(body, 'total') ?? 0) || 0,
  };
}

export function transitionOptions(body: unknown): TransitionOption[] {
  return list(field(body, 'transitions')).map((t) => ({
    id: text(field(t, 'id')),
    name: text(field(t, 'name')),
    toName: text(field(t, 'to', 'name')),
    toCategory: text(field(t, 'to', 'statusCategory', 'key')),
  }));
}

/** The gate's reads leave subtask types out; the demo project's reading keeps them, flagged. */
export function projectFrom(body: unknown, includeSubtasks = false): ProjectInfo {
  return {
    id: text(field(body, 'id')),
    key: text(field(body, 'key')),
    issueTypes: list(field(body, 'issueTypes'))
      .map((t) => ({
        id: text(field(t, 'id')),
        name: text(field(t, 'name')),
        subtask: field(t, 'subtask') === true,
      }))
      .filter((t) => includeSubtasks || !t.subtask),
  };
}

/** GET /rest/api/3/user/search: people only (no apps, no portal customers), active only. */
export function userOptions(body: unknown): UserOption[] {
  return list(body)
    .filter((u) => field(u, 'accountType') === 'atlassian' && field(u, 'active') !== false)
    .map((u) => ({
      accountId: text(field(u, 'accountId')),
      displayName: text(field(u, 'displayName')),
    }));
}

/**
 * The two usage endpoints of one workflow; a null body means Jira did not answer. A further
 * page of projects counts as one more project: the gate only needs to know whether any exist.
 */
export function usageFrom(
  projectsBody: unknown,
  issueTypesBody: unknown,
  projectId: string,
): WorkflowUsage {
  const projects = field(projectsBody, 'projects', 'values');
  const otherProjects = Array.isArray(projects)
    ? projects.filter((p) => text(field(p, 'id')) !== projectId).length +
      (field(projectsBody, 'projects', 'nextPageToken') ? 1 : 0)
    : null;
  const issueTypeIds = list(field(issueTypesBody, 'issueTypes', 'values')).map((t) =>
    text(field(t, 'id')),
  );
  return { otherProjects, issueTypeIds };
}
