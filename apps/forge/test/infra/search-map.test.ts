import { describe, expect, it } from 'vitest';
import type { IssueSnapshot } from '../../src/domain/content';
import { reopenNote } from '../../src/domain/note';
import { scanIssueFrom, statusMoves } from '../../src/infra/jira-map';
import { ForgeSearch, READ_CHUNK, VISIBLE_CHUNK, VISIBLE_PARALLEL } from '../../src/infra/search';
import type { Identity } from '../../src/ports';
import { snapshot } from '../factories';
import { MemoryLog } from '../fakes';
import { fakeJira, type JiraCall, okReply } from './fake-jira';

const adf = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

const comment = (id: string, text: string, accountType = 'customer') => ({
  id,
  body: adf(text),
  created: '2026-11-02T08:00:00.000+0000',
  author: { accountId: `acc-${id}`, accountType },
});

/** One issue as POST /rest/api/3/search/jql returns it with the scan's fields and properties. */
function searchIssue(
  key: string,
  comments = [comment('1', 'Thanks, that fixed it.')],
  total?: number,
) {
  return {
    id: `1${key.split('-')[1]}`,
    key,
    fields: {
      summary: `Question ${key}`,
      description: adf('How do I pair the reader?'),
      created: '2026-11-01T08:00:00.000+0000',
      resolutiondate: '2026-11-03T09:30:00.000+0000',
      status: { name: 'Resolved', statusCategory: { key: 'done' } },
      issuetype: { id: '10001' },
      project: { key: 'CORV' },
      comment: { comments, total: total ?? comments.length, maxResults: comments.length },
    },
    properties: { 'nightround-seed': { schemaVersion: 1, id: 'corv-r-0001', historical: true } },
  };
}

const keysIn = (jql: string) =>
  [...jql.matchAll(/"([A-Z][A-Z0-9_]*-\d+)"/g)].map((m) => String(m[1]));
const searches = (calls: JiraCall[], as: Identity) =>
  calls.filter((c) => c.as === as && c.path === '/rest/api/3/search/jql');
const jqlOf = (call: JiraCall) => String((call.body as { jql: string }).jql);

/** Answers key searches from `issues`; `refused` keys make Jira refuse the whole search. */
function searchServer(issues: Record<string, unknown>, refused: string[] = []) {
  return (call: JiraCall) => {
    const keys = keysIn(jqlOf(call));
    const bad = keys.filter((k) => refused.includes(k));
    if (bad.length > 0) {
      return {
        status: 400,
        body: {
          errorMessages: bad.map((k) => `An issue with key '${k}' does not exist for field 'key'.`),
          errors: {},
        },
      };
    }
    return okReply({ issues: keys.flatMap((k) => (issues[k] ? [issues[k]] : [])), isLast: true });
  };
}

const noReads = { read: async (): Promise<IssueSnapshot | null> => null };

describe('scanIssueFrom', () => {
  it('maps a search issue to a ScanIssue with its resolution date and embedded comments', () => {
    const { issue, fullRead } = scanIssueFrom(searchIssue('CORV-7'));
    expect(fullRead).toBe(false);
    expect(issue).toMatchObject({
      key: 'CORV-7',
      projectKey: 'CORV',
      issueTypeId: '10001',
      status: { name: 'Resolved', category: 'done' },
      summary: 'Question CORV-7',
      description: 'How do I pair the reader?',
      resolved: '2026-11-03T09:30:00.000+0000',
      comments: [{ id: '1', text: 'Thanks, that fixed it.', nightround: false }],
      properties: {
        triage: null,
        determination: null,
        seed: { schemaVersion: 1, id: 'corv-r-0001', historical: true },
      },
    });
  });

  it('reads a request that was never resolved as resolved null', () => {
    const raw = searchIssue('CORV-8');
    (raw.fields as Record<string, unknown>).resolutiondate = null;
    expect(scanIssueFrom(raw).issue.resolved).toBeNull();
  });

  it('asks for a full read when the comment total is above the comments returned', () => {
    expect(
      scanIssueFrom(searchIssue('CORV-9', [comment('1', 'a'), comment('2', 'b')], 3)).fullRead,
    ).toBe(true);
  });

  // The search leaves comment properties out, and the note rule needs them (Review Focus 4).
  it('asks for a full read when a comment may be one of Nightround’s notes', () => {
    expect(
      scanIssueFrom(searchIssue('CORV-10', [comment('1', reopenNote(4), 'atlassian')])).fullRead,
    ).toBe(true);
    expect(
      scanIssueFrom(searchIssue('CORV-11', [comment('1', 'Closing this.', 'app')])).fullRead,
    ).toBe(true);
  });
});

describe('ForgeSearch.readBatch', () => {
  it('searches as the app in `id in` chunks of at most 50 and keeps the order of the ids', async () => {
    const keys = Array.from({ length: 120 }, (_, i) => `CORV-${i + 1}`);
    const issues = Object.fromEntries(keys.map((k) => [k, searchIssue(k)]));
    const jira = fakeJira(searchServer(issues));
    const read = await new ForgeSearch(noReads, jira.as).readBatch([...keys].reverse());

    expect(READ_CHUNK).toBe(50);
    const calls = searches(jira.calls, 'app');
    expect(calls).toHaveLength(3);
    for (const call of calls) {
      expect(jqlOf(call)).toMatch(/^id in \(/);
      expect(keysIn(jqlOf(call)).length).toBeLessThanOrEqual(50);
      expect(call.body).toMatchObject({
        fields: [
          'summary',
          'description',
          'comment',
          'created',
          'resolutiondate',
          'status',
          'issuetype',
          'project',
        ],
        properties: ['nightround-triage', 'nightround-determination', 'nightround-seed'],
        maxResults: 50,
      });
    }
    expect(read.map((i) => i.key)).toEqual([...keys].reverse());
  });

  it('reads a request with more comments than embedded in full, keeping its resolution date', async () => {
    const full = snapshot({ key: 'CORV-2', comments: [] });
    const reads: [string, Identity][] = [];
    const reader = {
      read: async (key: string, as: Identity) => {
        reads.push([key, as]);
        return full;
      },
    };
    const issues = {
      'CORV-1': searchIssue('CORV-1'),
      'CORV-2': searchIssue('CORV-2', [comment('1', 'a')], 140),
    };
    const read = await new ForgeSearch(reader, fakeJira(searchServer(issues)).as).readBatch([
      'CORV-1',
      'CORV-2',
    ]);
    expect(reads).toEqual([['CORV-2', 'app']]);
    expect(read[1]).toEqual({ ...full, resolved: '2026-11-03T09:30:00.000+0000' });
  });

  it('follows nextPageToken when Jira returns fewer issues a page', async () => {
    const issues = Object.fromEntries(
      ['CORV-1', 'CORV-2', 'CORV-3'].map((k) => [k, searchIssue(k)]),
    );
    const jira = fakeJira((call) => {
      const token = (call.body as { nextPageToken?: string }).nextPageToken;
      return token === undefined
        ? okReply({ issues: [issues['CORV-1'], issues['CORV-2']], nextPageToken: 'p2' })
        : okReply({ issues: [issues['CORV-3']], isLast: true });
    });
    const read = await new ForgeSearch(noReads, jira.as).readBatch(['CORV-1', 'CORV-2', 'CORV-3']);
    expect(read.map((i) => i.key)).toEqual(['CORV-1', 'CORV-2', 'CORV-3']);
    const tokens = searches(jira.calls, 'app').map(
      (c) => (c.body as { nextPageToken?: string }).nextPageToken,
    );
    expect(tokens).toEqual([undefined, 'p2']);
  });

  it('drops a request Jira no longer finds and reads the rest', async () => {
    const issues = { 'CORV-1': searchIssue('CORV-1'), 'CORV-3': searchIssue('CORV-3') };
    const jira = fakeJira(searchServer(issues, ['CORV-2']));
    const read = await new ForgeSearch(noReads, jira.as).readBatch(['CORV-1', 'CORV-2', 'CORV-3']);
    expect(read.map((i) => i.key)).toEqual(['CORV-1', 'CORV-3']);
  });

  it('logs the keys it dropped, never text', async () => {
    const issues = { 'CORV-1': searchIssue('CORV-1') };
    const log = new MemoryLog();
    const jira = fakeJira(searchServer(issues, ['CORV-2', 'CORV-3']));
    await new ForgeSearch(noReads, jira.as, log).readBatch(['CORV-1', 'CORV-2', 'CORV-3']);
    expect(log.lines).toEqual([
      {
        level: 'warn',
        message: 'search dropped keys',
        data: { what: 'read closed requests', dropped: 2, keys: ['CORV-2', 'CORV-3'] },
      },
    ]);
  });

  it('reads the full requests a few at a time and keeps the order', async () => {
    const keys = Array.from({ length: 10 }, (_, i) => `CORV-${i + 1}`);
    const issues = Object.fromEntries(
      keys.map((k) => [k, searchIssue(k, [comment('1', 'a')], 140)]),
    );
    let running = 0;
    let peak = 0;
    const reader = {
      read: async (key: string) => {
        running++;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running--;
        return snapshot({ key, comments: [] });
      },
    };
    const read = await new ForgeSearch(reader, fakeJira(searchServer(issues)).as).readBatch(keys);
    expect(read.map((i) => i.key)).toEqual(keys);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(4);
  });

  it('throws when Jira refuses the search for another reason', async () => {
    const jira = fakeJira(() => ({ status: 400, body: { errorMessages: ['Bad JQL.'] } }));
    await expect(new ForgeSearch(noReads, jira.as).readBatch(['CORV-1'])).rejects.toThrow(
      /HTTP 400 Bad JQL\./,
    );
  });
});

describe('ForgeSearch.closedIds', () => {
  it('asks for keys only, follows the page token and stops at the limit', async () => {
    const page = (from: number, count: number, next: string | null) =>
      okReply({
        issues: Array.from({ length: count }, (_, i) => ({
          id: `${10000 + from + i}`,
          key: `CORV-${from + i}`,
        })),
        ...(next ? { nextPageToken: next } : { isLast: true }),
      });
    const jira = fakeJira((call) =>
      (call.body as { nextPageToken?: string }).nextPageToken
        ? page(500, 500, 'p3')
        : page(0, 500, 'p2'),
    );
    const ids = await new ForgeSearch(noReads, jira.as).closedIds('project = "CORV"', 501);
    expect(ids).toHaveLength(501);
    expect(ids[0]).toBe('CORV-0');
    expect(ids[500]).toBe('CORV-500');
    expect(searches(jira.calls, 'app')).toHaveLength(2);
    expect(jira.calls[0]?.body).toEqual({
      jql: 'project = "CORV"',
      fields: ['key'],
      maxResults: 500,
    });
  });
});

describe('ForgeSearch.closer', () => {
  const history = (id: string, created: string, accountId: string, items: unknown[]) => ({
    id,
    created,
    author: { accountId },
    items,
  });
  const status = (to: string) => ({ field: 'status', fieldtype: 'jira', from: '1', to });
  const changelog = {
    values: [
      history('1', '2026-10-01T08:00:00.000+0000', 'acc-first', [status('3')]),
      history('2', '2026-10-05T08:00:00.000+0000', 'acc-reopen', [status('2')]),
      history('3', '2026-10-09T08:00:00.000+0000', 'acc-closer', [status('4')]),
      history('4', '2026-10-10T08:00:00.000+0000', 'acc-assignee', [
        { field: 'assignee', to: 'x' },
      ]),
    ],
    total: 4,
    isLast: true,
  };
  const categories: Record<string, string> = { '2': 'indeterminate', '3': 'done', '4': 'done' };
  const server = (call: JiraCall) => {
    const statusId = call.path.match(/^\/rest\/api\/3\/status\/(\w+)$/)?.[1];
    if (statusId) return okReply({ id: statusId, statusCategory: { key: categories[statusId] } });
    return okReply(call.path.includes('CORV-1/') ? changelog : { values: [], total: 0 });
  };

  it('names who made the newest move into a Done-category status, as the app', async () => {
    const jira = fakeJira(server);
    const search = new ForgeSearch(noReads, jira.as);
    expect(await search.closer('CORV-1')).toBe('acc-closer');
    expect(jira.calls.every((c) => c.as === 'app')).toBe(true);
    expect(jira.calls[0]?.path).toBe('/rest/api/3/issue/CORV-1/changelog?startAt=0&maxResults=100');
  });

  it('reads each status once per job', async () => {
    const jira = fakeJira(server);
    const search = new ForgeSearch(noReads, jira.as);
    await search.closer('CORV-1');
    await search.closer('CORV-1');
    const statusReads = jira.calls.filter((c) => c.path.startsWith('/rest/api/3/status/'));
    expect(statusReads.map((c) => c.path)).toEqual(['/rest/api/3/status/4']);
  });

  it('is null when no move went into Done', async () => {
    expect(await new ForgeSearch(noReads, fakeJira(server).as).closer('CORV-2')).toBeNull();
  });

  it('orders status moves newest first', () => {
    expect(statusMoves(changelog.values).map((m) => m.accountId)).toEqual([
      'acc-closer',
      'acc-reopen',
      'acc-first',
    ]);
  });
});

describe('ForgeSearch.visible', () => {
  const visibleIssue = (key: string) => ({
    id: '1',
    key,
    fields: {
      summary: `Summary of ${key}`,
      resolutiondate: '2026-11-03T09:30:00.000+0000',
      status: { name: 'Resolved' },
    },
  });

  it('searches as the user in `key in` chunks of at most 100', async () => {
    const keys = Array.from({ length: 250 }, (_, i) => `CORV-${i + 1}`);
    const jira = fakeJira(searchServer(Object.fromEntries(keys.map((k) => [k, visibleIssue(k)]))));
    const seen = await new ForgeSearch(noReads, jira.as).visible(keys);

    expect(VISIBLE_CHUNK).toBe(100);
    const calls = searches(jira.calls, 'user');
    expect(calls).toHaveLength(3);
    for (const call of calls) {
      expect(jqlOf(call)).toMatch(/^key in \(/);
      expect(keysIn(jqlOf(call)).length).toBeLessThanOrEqual(100);
    }
    expect(seen.size).toBe(250);
    expect(seen.get('CORV-7')).toEqual({
      summary: 'Summary of CORV-7',
      resolved: '2026-11-03T09:30:00.000+0000',
      status: 'Resolved',
    });
  });

  // Review Focus 2: Jira refuses a search naming a request the user cannot see.
  it('leaves out the keys Jira refuses and keeps the others', async () => {
    const jira = fakeJira(
      searchServer({ 'CORV-1': visibleIssue('CORV-1'), 'CORV-3': visibleIssue('CORV-3') }, [
        'CORV-2',
      ]),
    );
    const seen = await new ForgeSearch(noReads, jira.as).visible(['CORV-1', 'CORV-2', 'CORV-3']);
    expect([...seen.keys()]).toEqual(['CORV-1', 'CORV-3']);
    expect(searches(jira.calls, 'user').map((c) => keysIn(jqlOf(c)))).toEqual([
      ['CORV-1', 'CORV-2', 'CORV-3'],
      ['CORV-1', 'CORV-3'],
    ]);
  });

  it('M5: checks chunks four at a time, not one after another', async () => {
    const keys = Array.from({ length: 450 }, (_, i) => `CORV-${i + 1}`);
    const answer = searchServer(Object.fromEntries(keys.map((k) => [k, visibleIssue(k)])));
    let inFlight = 0;
    let peak = 0;
    const jira = fakeJira(async (call) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 20));
      inFlight -= 1;
      return answer(call);
    });
    const seen = await new ForgeSearch(noReads, jira.as).visible(keys);

    expect(VISIBLE_PARALLEL).toBe(4);
    expect(searches(jira.calls, 'user')).toHaveLength(5);
    expect(peak).toBeLessThanOrEqual(4);
    expect(peak).toBeGreaterThanOrEqual(2);
    expect(seen.size).toBe(450);
    expect([...seen.keys()]).toEqual(keys);
  });

  it('M5: a refusal retries only its own chunk while the others proceed', async () => {
    const keys = Array.from({ length: 250 }, (_, i) => `CORV-${i + 1}`);
    const jira = fakeJira(
      searchServer(Object.fromEntries(keys.map((k) => [k, visibleIssue(k)])), ['CORV-150']),
    );
    const seen = await new ForgeSearch(noReads, jira.as).visible(keys);
    expect(seen.size).toBe(249);
    expect(seen.has('CORV-150')).toBe(false);
    const sizes = searches(jira.calls, 'user').map((c) => keysIn(jqlOf(c)).length);
    expect(sizes.sort((a, b) => a - b)).toEqual([50, 99, 100, 100]);
  });

  it('asks nothing for no keys', async () => {
    const jira = fakeJira(() => okReply({ issues: [] }));
    expect((await new ForgeSearch(noReads, jira.as).visible([])).size).toBe(0);
    expect(jira.calls).toHaveLength(0);
  });
});

describe('ForgeSearch.closedAsUser', () => {
  it('searches as the user with the visible fields, follows the page token and stops at the limit', async () => {
    const page = (from: number, count: number, next: string | null) =>
      okReply({
        issues: Array.from({ length: count }, (_, i) => ({
          key: `CORV-${from + i}`,
          fields: {
            summary: `S${from + i}`,
            resolutiondate: '2026-11-01T10:00:00.000+0000',
            status: { name: 'Resolved' },
          },
        })),
        ...(next ? { nextPageToken: next } : { isLast: true }),
      });
    const jira = fakeJira((call) =>
      (call.body as { nextPageToken?: string }).nextPageToken
        ? page(100, 100, null)
        : page(0, 100, 'p2'),
    );
    const found = await new ForgeSearch(noReads, jira.as).closedAsUser('project = "CORV"', 150);
    expect(found).toHaveLength(150);
    expect(found[0]).toEqual({
      key: 'CORV-0',
      summary: 'S0',
      resolved: '2026-11-01T10:00:00.000+0000',
      status: 'Resolved',
    });
    expect(searches(jira.calls, 'app')).toHaveLength(0);
    expect(searches(jira.calls, 'user')).toHaveLength(2);
    expect(jira.calls[0]?.body).toEqual({
      jql: 'project = "CORV"',
      fields: ['summary', 'resolutiondate', 'status'],
      maxResults: 100,
    });
  });
});
