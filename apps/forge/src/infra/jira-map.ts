import { PROPERTY_KEYS, SeedPropertySchema } from '@nightround/contract';
import type { UserOption } from '../api-types';
import { documentText } from '../domain/adf';
import type { IssueComment, IssueSnapshot } from '../domain/content';
import type { WorkflowUsage } from '../domain/gate';
import { field, list } from '../domain/json';
import { NOTE_TEXT_RE } from '../domain/note';
import type { Page } from '../domain/pages';
import type { TransitionOption } from '../domain/safety-net';
import { ISSUE_KEY_RE } from '../domain/settings';
import type { ProjectInfo, ScanIssue } from '../ports';

/** The comment property that marks Nightround's own notes, so triage never reads them. */
export const NOTE_PROPERTY = 'nightround-note';

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));
const textOrNull = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);

/** Jira's error text from an ErrorCollection body; empty for any other body. */
export function errorText(body: unknown): string {
  const messages = list(field(body, 'errorMessages')).map(String);
  const errors = field(body, 'errors');
  const fieldErrors = errors && typeof errors === 'object' ? Object.values(errors).map(String) : [];
  return [...messages, ...fieldErrors].join(' | ');
}

/**
 * Which part of a new project Jira says is taken (R19). Plan 4's live reply named both: "A project
 * with that name already exists. | Project 'Corvane Support' uses this project key." The field
 * names come first; the wording is the fallback for a reply without them.
 */
export function takenField(body: unknown): 'key' | 'name' | null {
  const errors = field(body, 'errors');
  if (errors && typeof errors === 'object') {
    if ('projectKey' in errors) return 'key';
    if ('projectName' in errors) return 'name';
  }
  const text = errorText(body).toLowerCase();
  if (text.includes('uses this project key')) return 'key';
  if (text.includes('name already exists')) return 'name';
  return null;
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

/** One page of POST /rest/api/3/search/jql; the token is null on the last page. */
export function searchPage(body: unknown): { issues: unknown[]; nextPageToken: string | null } {
  const token = field(body, 'nextPageToken');
  const last = field(body, 'isLast') === true;
  return {
    issues: list(field(body, 'issues')),
    nextPageToken: !last && typeof token === 'string' && token !== '' ? token : null,
  };
}

/** `id in ("A-1", "A-2")`. Request keys only, so no other text reaches the JQL. */
export function keyJql(clause: 'id' | 'key', keys: string[]): string {
  if (keys.some((key) => !ISSUE_KEY_RE.test(key))) throw new Error('Not a request key.');
  return `${clause} in (${keys.map((key) => `"${key}"`).join(', ')})`;
}

/**
 * The keys of `keys` that Jira's error text names in quotes. Jira refuses a whole search that
 * names a request it cannot find or the caller cannot see ("An issue with key 'X' does not exist").
 */
export function refusedKeys(body: unknown, keys: string[]): string[] {
  const message = errorText(body);
  return keys.filter((key) => message.includes(`'${key}'`) || message.includes(`"${key}"`));
}

/**
 * One issue of a scan's search, with its resolution date. The search embeds the comments without
 * their properties, so the issue is read again in full when Jira embedded fewer comments than it
 * has, or when a comment may be one of Nightround's notes (an app wrote it, or its whole text is a
 * note): the note rule of Review Focus 4 needs the `nightround-note` property.
 */
export function scanIssueFrom(raw: unknown): { issue: ScanIssue; fullRead: boolean } {
  const fields = field(raw, 'fields');
  const embedded = list(field(fields, 'comment', 'comments'));
  const comments = embedded.map(commentFrom);
  const total = Number(field(fields, 'comment', 'total') ?? embedded.length) || 0;
  const mayBeNote = embedded.some(
    (raw, i) =>
      field(raw, 'author', 'accountType') === 'app' || NOTE_TEXT_RE.test(comments[i]?.text ?? ''),
  );
  return {
    issue: {
      ...snapshotFrom(raw, comments),
      resolved: textOrNull(field(fields, 'resolutiondate')),
    },
    fullRead: total > embedded.length || mayBeNote,
  };
}

/** One issue of the user's visibility search: what the Night round page shows of it. */
export function visibleFrom(
  raw: unknown,
): [string, { summary: string; resolved: string | null; status: string }] {
  const fields = field(raw, 'fields');
  return [
    text(field(raw, 'key')),
    {
      summary: text(field(fields, 'summary')),
      resolved: textOrNull(field(fields, 'resolutiondate')),
      status: text(field(fields, 'status', 'name')),
    },
  ];
}

/** One page of GET /rest/api/3/issue/{key}/changelog: the histories, oldest first. */
export function changelogPage(body: unknown): Page<unknown> {
  return {
    values: list(field(body, 'values')),
    total: Number(field(body, 'total') ?? 0) || 0,
  };
}

/** Every status change in the histories, newest first (by time, then history id): who, and to which status. */
export function statusMoves(
  histories: unknown[],
): { accountId: string | null; toStatusId: string }[] {
  return histories
    .map((history, index) => ({
      history,
      index,
      at: Date.parse(text(field(history, 'created'))),
      id: Number(field(history, 'id')),
    }))
    .sort((a, b) => b.at - a.at || b.id - a.id || b.index - a.index)
    .flatMap(({ history }) =>
      list(field(history, 'items'))
        .filter(
          (item) =>
            (field(item, 'field') === 'status' || field(item, 'fieldId') === 'status') &&
            text(field(item, 'to')) !== '',
        )
        .map((item) => ({
          accountId: textOrNull(field(history, 'author', 'accountId')),
          toStatusId: text(field(item, 'to')),
        })),
    );
}

/** POST /rest/api/3/issue/bulk: the keys Jira created, in request order, and one line per refused item. */
export function bulkResult(body: unknown): { keys: string[]; errors: string[] } {
  return {
    keys: list(field(body, 'issues')).map((issue) => text(field(issue, 'key'))),
    errors: list(field(body, 'errors')).map((error) => {
      const item = Number(field(error, 'failedElementNumber'));
      const reason =
        errorText(field(error, 'elementErrors')) || `HTTP ${text(field(error, 'status'))}`;
      return Number.isInteger(item) ? `request ${item + 1}: ${reason}` : reason;
    }),
  };
}

/** The seed ID of a search issue that carries a well-formed `nightround-seed` property. */
export function seedIdOf(raw: unknown): string | null {
  const parsed = SeedPropertySchema.safeParse(field(raw, 'properties', PROPERTY_KEYS.seed));
  return parsed.success ? parsed.data.id : null;
}

/** GET /rest/api/3/issue/{key}?fields=status,comment: the comment total and whether it is Done. */
export function progressFrom(body: unknown): { comments: number; done: boolean } {
  return {
    comments: Number(field(body, 'fields', 'comment', 'total') ?? 0) || 0,
    done: field(body, 'fields', 'status', 'statusCategory', 'key') === 'done',
  };
}
