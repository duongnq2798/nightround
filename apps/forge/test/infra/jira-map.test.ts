import { describe, expect, it } from 'vitest';
import { safetyNetComment } from '../../src/domain/safety-net';
import {
  commentFrom,
  commentPage,
  errorText,
  NOTE_PROPERTY,
  projectFrom,
  retryAfterSeconds,
  snapshotFrom,
  takenField,
  transitionOptions,
  usageFrom,
  userOptions,
} from '../../src/infra/jira-map';

const adf = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

const issue = (fields: Record<string, unknown> = {}, properties: Record<string, unknown> = {}) => ({
  key: 'NRT-7',
  fields: {
    summary: 'Pump alarm',
    description: adf('It beeped all night.'),
    created: '2026-11-30T09:15:00.000+0700',
    status: { name: 'Resolved', statusCategory: { key: 'done' } },
    issuetype: { id: '10001' },
    project: { key: 'NRT' },
    ...fields,
  },
  properties,
});

describe('snapshotFrom', () => {
  it('maps the fields, the status category and the three properties', () => {
    const snap = snapshotFrom(
      issue(
        {},
        { 'nightround-triage': { verdict: 'likely' }, 'nightround-seed': { historical: true } },
      ),
      [],
    );
    expect(snap).toMatchObject({
      key: 'NRT-7',
      projectKey: 'NRT',
      issueTypeId: '10001',
      created: '2026-11-30T09:15:00.000+0700',
      status: { name: 'Resolved', category: 'done' },
      summary: 'Pump alarm',
      description: 'It beeped all night.',
      comments: [],
    });
    expect(snap.properties).toEqual({
      triage: { verdict: 'likely' },
      determination: null,
      seed: { historical: true },
    });
  });

  it('reads a missing description as empty text', () => {
    expect(snapshotFrom(issue({ description: null }), []).description).toBe('');
  });
});

describe('commentPage', () => {
  // Final review I2: the note property alone is writable by anyone who can comment; a note
  // counts only when an app account wrote it, or a person could hide text from triage.
  it('keeps the order and marks Nightround notes, written by an app account only', () => {
    const note = [{ key: NOTE_PROPERTY, value: { schemaVersion: 1 } }];
    const page = commentPage({
      total: 3,
      comments: [
        { id: '1', created: '2026-11-30T10:00:00.000+0700', body: adf('first'), properties: [] },
        {
          id: '2',
          created: '2026-11-30T11:00:00.000+0700',
          author: { accountId: 'app-1', accountType: 'app' },
          body: adf('note'),
          properties: note,
        },
        {
          id: '3',
          created: '2026-11-30T12:00:00.000+0700',
          author: { accountId: 'acc-agent', accountType: 'atlassian' },
          body: adf('hidden'),
          properties: note,
        },
      ],
    });
    expect(page.total).toBe(3);
    expect(page.values.map((c) => [c.id, c.text, c.nightround])).toEqual([
      ['1', 'first', false],
      ['2', 'note', true],
      ['3', 'hidden', false],
    ]);
  });

  it('reads a reply without comments as an empty last page', () => {
    expect(commentPage({})).toEqual({ values: [], total: 0 });
  });
});

describe('commentFrom', () => {
  const note = [{ key: NOTE_PROPERTY, value: { schemaVersion: 1 } }];
  const user = { accountId: 'acc-agent', accountType: 'atlassian' };
  const comment = (text: string, properties: unknown[] = note, author: unknown = user) => ({
    id: '9',
    created: '2026-11-30T12:00:00.000+0700',
    author,
    body: adf(text),
    properties,
  });

  // Review Focus 4: the reopen note is written as the user, so the exact text counts too.
  it('counts a note a person wrote when its whole text is a Nightround note', () => {
    expect(
      commentFrom(comment('Reopened by Night round #12: possible unevaluated complaint.'))
        .nightround,
    ).toBe(true);
    expect(
      commentFrom(comment(`  ${safetyNetComment({ reopened: true, state: 'ok' })} `)).nightround,
    ).toBe(true);
  });

  it('reads a forged property on any other text like any comment', () => {
    expect(commentFrom(comment('The pump failed again.')).nightround).toBe(false);
    expect(
      commentFrom(comment('Reopened by Night round #12: possible unevaluated complaint. Call me.'))
        .nightround,
    ).toBe(false);
  });

  it('needs the property even when the text is a note', () => {
    expect(
      commentFrom(comment('Reopened by Night round #12: possible unevaluated complaint.', []))
        .nightround,
    ).toBe(false);
  });

  it('still counts any text an app account wrote with the property', () => {
    const app = { accountId: 'app-1', accountType: 'app' };
    expect(commentFrom(comment('anything', note, app)).nightround).toBe(true);
  });
});

describe('transitionOptions', () => {
  it('keeps the target status and its category', () => {
    const body = {
      transitions: [
        { id: '21', name: 'Resolve', to: { name: 'Resolved', statusCategory: { key: 'done' } } },
      ],
    };
    expect(transitionOptions(body)).toEqual([
      { id: '21', name: 'Resolve', toName: 'Resolved', toCategory: 'done' },
    ]);
  });
});

describe('projectFrom', () => {
  it('leaves sub-task issue types out', () => {
    const body = {
      id: '10000',
      key: 'NRT',
      issueTypes: [
        { id: '10001', name: 'Get IT help', subtask: false },
        { id: '10002', name: 'Sub-task', subtask: true },
      ],
    };
    expect(projectFrom(body)).toEqual({
      id: '10000',
      key: 'NRT',
      issueTypes: [{ id: '10001', name: 'Get IT help', subtask: false }],
    });
  });

  it('keeps them, flagged, when asked (the demo project reading)', () => {
    const body = {
      id: '10100',
      key: 'CORV',
      issueTypes: [
        { id: '10001', name: 'Report a problem', subtask: false },
        { id: '10002', name: 'Sub-task', subtask: true },
      ],
    };
    expect(projectFrom(body, true).issueTypes).toEqual([
      { id: '10001', name: 'Report a problem', subtask: false },
      { id: '10002', name: 'Sub-task', subtask: true },
    ]);
  });
});

describe('userOptions', () => {
  it('keeps active Atlassian accounts only', () => {
    const body = [
      { accountId: 'a', displayName: 'Dana', accountType: 'atlassian', active: true },
      { accountId: 'b', displayName: 'Bot', accountType: 'app', active: true },
      { accountId: 'c', displayName: 'Gone', accountType: 'atlassian', active: false },
      { accountId: 'd', displayName: 'Portal', accountType: 'customer', active: true },
    ];
    expect(userOptions(body)).toEqual([{ accountId: 'a', displayName: 'Dana' }]);
  });
});

describe('usageFrom', () => {
  it('counts the other projects and lists this project’s issue types', () => {
    const projects = { projects: { values: [{ id: '100' }, { id: '200' }] } };
    const types = { issueTypes: { values: [{ id: '10001' }] } };
    expect(usageFrom(projects, types, '100')).toEqual({
      otherProjects: 1,
      issueTypeIds: ['10001'],
    });
  });

  it('counts a further page as another project', () => {
    const projects = { projects: { values: [{ id: '100' }], nextPageToken: 'x' } };
    expect(usageFrom(projects, null, '100')).toEqual({ otherProjects: 1, issueTypeIds: [] });
  });

  it('says it does not know when Jira did not answer', () => {
    expect(usageFrom(null, { issueTypes: { values: [{ id: '1' }] } }, '100')).toEqual({
      otherProjects: null,
      issueTypeIds: ['1'],
    });
  });
});

describe('errorText', () => {
  it('joins Jira error messages and field errors', () => {
    const body = { errorMessages: ['Nope.'], errors: { resolution: 'Resolution is required.' } };
    expect(errorText(body)).toBe('Nope. | Resolution is required.');
    expect(errorText('<html>')).toBe('');
  });
});

describe('retryAfterSeconds', () => {
  it('reads Retry-After, defaults to 30 s and caps at 15 min', () => {
    expect(retryAfterSeconds('12')).toBe(12);
    expect(retryAfterSeconds('2.5')).toBe(3);
    expect(retryAfterSeconds(null)).toBe(30);
    expect(retryAfterSeconds('soon')).toBe(30);
    expect(retryAfterSeconds('86400')).toBe(900);
  });
});

describe('takenField (R19)', () => {
  it('names the key first, then the name, from the field errors', () => {
    const both = {
      errorMessages: [],
      errors: {
        projectName: 'A project with that name already exists.',
        projectKey: "Project 'Corvane Support' uses this project key.",
      },
    };
    expect(takenField(both)).toBe('key');
    expect(
      takenField({ errors: { projectName: 'A project with that name already exists.' } }),
    ).toBe('name');
  });

  it('falls back to the wording when the reply has no field names', () => {
    expect(takenField({ errorMessages: ["Project 'X' uses this project key."] })).toBe('key');
    expect(takenField({ errorMessages: ['A project with that name already exists.'] })).toBe(
      'name',
    );
    expect(takenField({ errorMessages: ['You must specify a project type.'] })).toBeNull();
    expect(takenField('not json')).toBeNull();
  });
});
