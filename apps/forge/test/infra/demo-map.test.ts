import { describe, expect, it } from 'vitest';
import { adfDocument, documentText } from '../../src/domain/adf';
import { ForgeDemo } from '../../src/infra/demo';
import type { ProjectInfo } from '../../src/ports';
import { ProjectTaken } from '../../src/services/errors';
import { fakeJira, type JiraCall, okReply } from './fake-jira';

const project: ProjectInfo = {
  id: '10100',
  key: 'CORV',
  issueTypes: [{ id: '10001', name: 'Support', subtask: false }],
};
const seed = (id: string) => ({ schemaVersion: 1 as const, id, historical: true });
const noIssues = {
  transitionsAsUser: async () => [],
  setDetermination: async () => undefined,
};

describe('adfDocument', () => {
  it('makes one paragraph per blank-line-separated block, keeping single line breaks', () => {
    const doc = adfDocument('First line\nsecond line\n\n\nNext block.\n');
    expect(doc).toEqual({
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'First line' },
            { type: 'hardBreak' },
            { type: 'text', text: 'second line' },
          ],
        },
        { type: 'paragraph', content: [{ type: 'text', text: 'Next block.' }] },
      ],
    });
    expect(documentText(doc)).toBe('First line\nsecond line\nNext block.');
  });
});

describe('ForgeDemo', () => {
  it('turns a 400 that names the key into ProjectTaken, and any other 400 into a plain error', async () => {
    const taken = fakeJira(() => ({
      status: 400,
      body: { errors: { projectKey: "Project 'Corvane Support' uses this project key." } },
    }));
    const input = {
      key: 'CORV',
      name: 'Corvane Support',
      template: 'com.atlassian.servicedesk:simplified-external-service-desk',
      leadAccountId: 'acc-admin',
    };
    const error = await new ForgeDemo(noIssues, taken.as).createProject(input).catch((e) => e);
    expect(error).toBeInstanceOf(ProjectTaken);
    expect(error).toMatchObject({ field: 'key' });
    const other = fakeJira(() => ({ status: 400, body: { errorMessages: ['Bad template.'] } }));
    const plain = await new ForgeDemo(noIssues, other.as).createProject(input).catch((e) => e);
    expect(plain).not.toBeInstanceOf(ProjectTaken);
    expect(String(plain)).toContain('Bad template.');
  });

  it('reads the project as the user, keeping subtask types flagged', async () => {
    const jira = fakeJira((call) =>
      call.path === '/rest/api/3/project/CORV'
        ? okReply({
            id: '10100',
            key: 'CORV',
            issueTypes: [
              { id: '1', name: 'Support', subtask: false },
              { id: '2', name: 'Sub-task', subtask: true },
            ],
          })
        : { status: 404, body: { errorMessages: ['No project.'] } },
    );
    const demo = new ForgeDemo(noIssues, jira.as);
    expect(await demo.project('CORV')).toEqual({
      id: '10100',
      key: 'CORV',
      issueTypes: [
        { id: '1', name: 'Support', subtask: false },
        { id: '2', name: 'Sub-task', subtask: true },
      ],
    });
    expect(await demo.project('NOPE')).toBeNull();
    expect(jira.calls.every((c) => c.as === 'user')).toBe(true);
  });

  it('creates the service project with the caller as lead, then reads it back', async () => {
    const jira = fakeJira((call) =>
      call.method === 'POST'
        ? { status: 201, body: { id: '10100', key: 'CORV' } }
        : okReply({ id: '10100', key: 'CORV', issueTypes: [] }),
    );
    const created = await new ForgeDemo(noIssues, jira.as).createProject({
      key: 'CORV',
      name: 'Corvane Support',
      template: 'com.atlassian.servicedesk:simplified-external-service-desk',
      leadAccountId: 'acc-admin',
    });
    expect(created.key).toBe('CORV');
    expect(jira.calls[0]).toEqual({
      as: 'user',
      method: 'POST',
      path: '/rest/api/3/project',
      body: {
        key: 'CORV',
        name: 'Corvane Support',
        projectTypeKey: 'service_desk',
        projectTemplateKey: 'com.atlassian.servicedesk:simplified-external-service-desk',
        leadAccountId: 'acc-admin',
      },
    });
  });

  it('deletes the project to the trash', async () => {
    const jira = fakeJira(() => ({ status: 204, body: null }));
    await new ForgeDemo(noIssues, jira.as).deleteProject('CORV');
    expect(jira.calls).toEqual([
      {
        as: 'user',
        method: 'DELETE',
        path: '/rest/api/3/project/CORV?enableUndo=true',
        body: undefined,
      },
    ]);
  });

  it('bulk-creates with ADF descriptions and the seed property, keys in input order', async () => {
    const jira = fakeJira((call) =>
      call.path === '/rest/api/3/search/jql'
        ? okReply({
            issues: [
              { key: 'CORV-1', properties: { 'nightround-seed': seed('corv-r-0001') } },
              { key: 'CORV-2', properties: { 'nightround-seed': seed('corv-r-0002') } },
            ],
            isLast: true,
          })
        : {
            status: 201,
            body: {
              issues: [
                { id: '1', key: 'CORV-1' },
                { id: '2', key: 'CORV-2' },
              ],
              errors: [],
            },
          },
    );
    const keys = await new ForgeDemo(noIssues, jira.as).bulkCreate(project, '10001', [
      { summary: 'Pairing', description: 'How do I pair?\n\nThanks.', seed: seed('corv-r-0001') },
      { summary: 'Login', description: 'Cannot log in.', seed: seed('corv-r-0002') },
    ]);
    expect(keys).toEqual(['CORV-1', 'CORV-2']);
    const body = jira.calls[0]?.body as { issueUpdates: unknown[] };
    expect(jira.calls[0]).toMatchObject({
      as: 'user',
      method: 'POST',
      path: '/rest/api/3/issue/bulk',
    });
    expect(body.issueUpdates[0]).toEqual({
      fields: {
        project: { id: '10100' },
        issuetype: { id: '10001' },
        summary: 'Pairing',
        description: adfDocument('How do I pair?\n\nThanks.'),
      },
      properties: [{ key: 'nightround-seed', value: seed('corv-r-0001') }],
    });
  });

  it('reads the keys back by seed, so a reversed reply still gives the input order', async () => {
    const jira = fakeJira((call) =>
      call.path === '/rest/api/3/issue/bulk'
        ? {
            status: 201,
            body: {
              issues: [
                { id: '12', key: 'CORV-2' },
                { id: '11', key: 'CORV-1' },
              ],
              errors: [],
            },
          }
        : okReply({
            issues: [
              { key: 'CORV-2', properties: { 'nightround-seed': seed('corv-r-0002') } },
              { key: 'CORV-1', properties: { 'nightround-seed': seed('corv-r-0001') } },
            ],
            isLast: true,
          }),
    );
    const keys = await new ForgeDemo(noIssues, jira.as).bulkCreate(project, '10001', [
      { summary: 'Pairing', description: 'a', seed: seed('corv-r-0001') },
      { summary: 'Login', description: 'b', seed: seed('corv-r-0002') },
    ]);
    expect(keys).toEqual(['CORV-1', 'CORV-2']);
    expect(jira.calls[1]).toEqual({
      as: 'user',
      method: 'POST',
      path: '/rest/api/3/search/jql',
      body: {
        jql: 'id in (12, 11)',
        fields: ['key'],
        properties: ['nightround-seed'],
        reconcileIssues: [12, 11],
        maxResults: 2,
      },
    });
  });

  it('throws when a seed is missing or appears twice, never guessing', async () => {
    const reply = (found: unknown[]) =>
      fakeJira((call) =>
        call.path === '/rest/api/3/issue/bulk'
          ? {
              status: 201,
              body: {
                issues: [
                  { id: '11', key: 'CORV-1' },
                  { id: '12', key: 'CORV-2' },
                ],
                errors: [],
              },
            }
          : okReply({ issues: found, isLast: true }),
      );
    const items = [
      { summary: 'a', description: 'a', seed: seed('corv-r-0001') },
      { summary: 'b', description: 'b', seed: seed('corv-r-0002') },
    ];
    const at = (key: string, id: string) => ({ key, properties: { 'nightround-seed': seed(id) } });
    const missing = reply([at('CORV-1', 'corv-r-0001')]);
    await expect(
      new ForgeDemo(noIssues, missing.as).bulkCreate(project, '10001', items),
    ).rejects.toThrow('The seed corv-r-0002 is missing from the new requests.');
    const twice = reply([at('CORV-1', 'corv-r-0001'), at('CORV-2', 'corv-r-0001')]);
    await expect(
      new ForgeDemo(noIssues, twice.as).bulkCreate(project, '10001', items),
    ).rejects.toThrow('The seed corv-r-0001 appears twice in the new requests.');
  });

  it('throws listing Jira’s per-item errors', async () => {
    const jira = fakeJira(() => ({
      status: 201,
      body: {
        issues: [{ id: '1', key: 'CORV-1' }],
        errors: [
          {
            status: 400,
            elementErrors: { errorMessages: [], errors: { summary: 'Summary is too long.' } },
            failedElementNumber: 1,
          },
        ],
      },
    }));
    await expect(
      new ForgeDemo(noIssues, jira.as).bulkCreate(project, '10001', [
        { summary: 'a', description: 'a', seed: seed('a') },
        { summary: 'b', description: 'b', seed: seed('b') },
      ]),
    ).rejects.toThrow('create the demo requests: request 2: Summary is too long.');
  });

  it('marks an internal comment for JSM and leaves a public one plain', async () => {
    const jira = fakeJira(() => ({ status: 201, body: { id: '9' } }));
    const demo = new ForgeDemo(noIssues, jira.as);
    await demo.comment('CORV-1', 'Internal note.', true);
    await demo.comment('CORV-1', 'Hello.', false);
    expect(jira.calls.map((c) => c.body)).toEqual([
      {
        body: adfDocument('Internal note.'),
        properties: [{ key: 'sd.public.comment', value: { internal: true } }],
      },
      { body: adfDocument('Hello.') },
    ]);
    expect(jira.calls.every((c) => c.path === '/rest/api/3/issue/CORV-1/comment')).toBe(true);
  });

  describe('the resolution of a Done transition', () => {
    const doneTransition = (resolution?: { id: string; name: string }[]) => ({
      id: '21',
      name: 'Mark as done',
      to: { name: 'Done', statusCategory: { key: 'done' } },
      ...(resolution
        ? { fields: { resolution: { required: false, allowedValues: resolution } } }
        : {}),
    });
    const answering = (resolution?: { id: string; name: string }[]) =>
      fakeJira((call) =>
        call.method === 'GET'
          ? okReply({ transitions: [doneTransition(resolution)] })
          : { status: 204, body: null },
      );

    it('reads the screens with one call and sends the allowed "Done" over the other values', async () => {
      const jira = answering([
        { id: '1', name: 'Fixed' },
        { id: '2', name: 'Done' },
      ]);
      const demo = new ForgeDemo(noIssues, jira.as);
      const options = await demo.transitions('CORV-1');
      expect(options).toEqual([
        { id: '21', name: 'Mark as done', toName: 'Done', toCategory: 'done' },
      ]);
      await demo.transition('CORV-1', '21');
      expect(jira.calls.map((c) => c.path)).toEqual([
        '/rest/api/3/issue/CORV-1/transitions?expand=transitions.fields',
        '/rest/api/3/issue/CORV-1/transitions',
      ]);
      expect(jira.calls[1]?.body).toEqual({
        transition: { id: '21' },
        fields: { resolution: { id: '2' } },
      });
    });

    it('sends the first allowed value when none is named Done', async () => {
      const jira = answering([
        { id: '7', name: 'Fixed' },
        { id: '8', name: "Won't do" },
      ]);
      const demo = new ForgeDemo(noIssues, jira.as);
      await demo.transitions('CORV-1');
      await demo.transition('CORV-1', '21');
      expect(jira.calls[1]?.body).toEqual({
        transition: { id: '21' },
        fields: { resolution: { id: '7' } },
      });
    });

    it('sends no resolution into a status that is not Done, even if the screen offers one', async () => {
      const jira = fakeJira((call) =>
        call.method === 'GET'
          ? okReply({
              transitions: [
                {
                  id: '31',
                  name: 'Start',
                  to: { name: 'In progress', statusCategory: { key: 'indeterminate' } },
                  fields: { resolution: { allowedValues: [{ id: '2', name: 'Done' }] } },
                },
              ],
            })
          : { status: 204, body: null },
      );
      const demo = new ForgeDemo(noIssues, jira.as);
      await demo.transitions('CORV-1');
      await demo.transition('CORV-1', '31');
      expect(jira.calls[1]?.body).toEqual({ transition: { id: '31' } });
    });

    it('sends no resolution when the screen offers none, and warns once per load', async () => {
      const jira = answering();
      const warnings: { message: string; data?: Record<string, unknown> }[] = [];
      const log = {
        info: () => undefined,
        warn: (message: string, data?: Record<string, unknown>) => warnings.push({ message, data }),
      };
      const demo = new ForgeDemo(noIssues, jira.as, log);
      for (const key of ['CORV-1', 'CORV-2']) {
        await demo.transitions(key);
        await demo.transition(key, '21');
      }
      expect(jira.calls.filter((c) => c.method === 'POST').map((c) => c.body)).toEqual([
        { transition: { id: '21' } },
        { transition: { id: '21' } },
      ]);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]?.data).toEqual({ transition: 'Mark as done' });
    });
  });

  it('sends resolution Done when the transition asks for one', async () => {
    const jira = fakeJira((call) =>
      (call.body as { fields?: unknown }).fields
        ? { status: 204, body: null }
        : { status: 400, body: { errors: { resolution: 'Resolution is required.' } } },
    );
    await new ForgeDemo(noIssues, jira.as).transition('CORV-1', '21');
    expect(jira.calls.map((c) => c.body)).toEqual([
      { transition: { id: '21' } },
      { transition: { id: '21' }, fields: { resolution: { name: 'Done' } } },
    ]);
  });

  it('does not retry a 400 that does not name the resolution', async () => {
    const jira = fakeJira(() => ({
      status: 400,
      body: { errorMessages: ['The transition needs a reviewer.'] },
    }));
    await expect(new ForgeDemo(noIssues, jira.as).transition('CORV-1', '21')).rejects.toThrow(
      'transition CORV-1: HTTP 400 The transition needs a reviewer.',
    );
    expect(jira.calls).toHaveLength(1);
  });

  it('finds the seeded requests of a project across pages', async () => {
    const jira = fakeJira((call: JiraCall) => {
      const token = (call.body as { nextPageToken?: string }).nextPageToken;
      return token
        ? okReply({
            issues: [{ key: 'CORV-3', properties: { 'nightround-seed': seed('corv-h-03') } }],
            isLast: true,
          })
        : okReply({
            issues: [
              { key: 'CORV-1', properties: { 'nightround-seed': seed('corv-r-0001') } },
              { key: 'CORV-2', properties: {} },
            ],
            nextPageToken: 'p2',
          });
    });
    const found = await new ForgeDemo(noIssues, jira.as).seededKeys('CORV');
    expect([...found]).toEqual([
      ['corv-r-0001', 'CORV-1'],
      ['corv-h-03', 'CORV-3'],
    ]);
    expect(jira.calls[0]).toMatchObject({
      as: 'user',
      path: '/rest/api/3/search/jql',
      body: { jql: 'project = "CORV" ORDER BY created ASC', properties: ['nightround-seed'] },
    });
  });

  it('reads a request’s comment total and whether it is Done', async () => {
    const jira = fakeJira(() =>
      okReply({
        key: 'CORV-1',
        fields: {
          status: { statusCategory: { key: 'done' } },
          comment: { total: 3, comments: [] },
        },
      }),
    );
    expect(await new ForgeDemo(noIssues, jira.as).progress('CORV-1')).toEqual({
      comments: 3,
      done: true,
    });
    expect(jira.calls[0]?.path).toBe('/rest/api/3/issue/CORV-1?fields=status,comment');
  });
});
