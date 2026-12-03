import type { FindingRow, Identity, ScanRow } from '../src/ports';
import { snapshot } from './factories';
import { fakeDeps } from './fakes';

type F = ReturnType<typeof fakeDeps>;

const appRead = (what: string) =>
  new Error(`${what} read Jira as the app; MCP blocks asApp (Review Focus 2)`);

/** Replaces each named method with one that throws: an app-identity read or an app-identity write (`issues.setDetermination` stays open on purpose: it is a write as the user). */
function blockAll(port: object, name: string, methods: string[]) {
  for (const method of methods) {
    (port as Record<string, unknown>)[method] = async () => {
      throw appRead(`${name}.${method}`);
    };
  }
}

/**
 * Review Focus 2: every way the ports read Jira as the app throws, so an action that would work in
 * a unit test and fail in Claude Code fails here first.
 */
export function userOnly(f: F): F {
  f.search.closedIds = async () => {
    throw appRead('search.closedIds');
  };
  f.search.readBatch = async () => {
    throw appRead('search.readBatch');
  };
  f.search.closer = async () => {
    throw appRead('search.closer');
  };
  const read = f.issues.read.bind(f.issues);
  f.issues.read = async (key: string, as: Identity) => {
    if (as !== 'user') throw appRead('issues.read');
    return read(key, as);
  };
  const name = f.issues.displayName.bind(f.issues);
  f.issues.displayName = async (accountId: string, as: Identity = 'app') => {
    if (as !== 'user') throw appRead('issues.displayName');
    return name(accountId, as);
  };
  blockAll(f.issues, 'issues', [
    'setTriage',
    'transitions',
    'transition',
    'addInternalComment',
    'deleteComment',
  ]);
  blockAll(f.gates, 'gates', [
    'project',
    'workflows',
    'usage',
    'apply',
    'createTestIssue',
    'statusOf',
    'transitionsOf',
    'move',
    'tryTransition',
    'setTestDetermination',
    'deleteIssue',
  ]);
  blockAll(f.llm, 'llm', ['create']);
  return f;
}

/**
 * CORV protected, with `count` closed requests CORV-1..count that the caller can view, newest
 * resolved first, and the reviewer's and the closer's names. Wrapped in userOnly.
 */
export function actionDeps(count = 6): F {
  const f = fakeDeps();
  f.settings.value.protectedProjects = ['CORV'];
  f.settings.value.reviewers = ['acc-reviewer'];
  f.search.issues = Array.from({ length: count }, (_, i) => ({
    ...snapshot({
      key: `CORV-${i + 1}`,
      projectKey: 'CORV',
      summary: `Request ${i + 1}`,
      status: { name: 'Resolved', category: 'done' },
    }),
    resolved: new Date(Date.UTC(2026, 10, 29) - i * 3_600_000).toISOString(),
  }));
  f.issues.names.set('acc-reviewer', 'Rae Reviewer');
  f.issues.names.set('acc-closer', 'Casey Closer');
  return userOnly(f);
}

/** A finished round #4 of CORV. */
export function doneScan(over: Partial<ScanRow> = {}): ScanRow {
  return {
    id: 'scan-4',
    seq: 4,
    projectKey: 'CORV',
    windowDays: 90,
    startedBy: 'acc-reviewer',
    startedAt: '2026-11-29T01:00:00.000Z',
    finishedAt: '2026-11-29T01:02:00.000Z',
    status: 'done',
    issueIds: null,
    cursor: 6,
    total: 6,
    capped: false,
    reviewed: 6,
    skipped: 0,
    evaluated: 0,
    candidates: 2,
    held: 0,
    llmCalls: 3,
    error: null,
    updatedAt: '2026-11-29T01:02:00.000Z',
    ...over,
  };
}

/** An open finding of round #4 on the request. */
export function findingRow(issueKey: string, over: Partial<FindingRow> = {}): FindingRow {
  return {
    scanId: 'scan-4',
    issueKey,
    position: Number(issueKey.split('-')[1]),
    score: 50,
    verdict: 'possible',
    harmSignal: false,
    held: false,
    evidence: [{ quote: 'the alarm did not sound', source: 'description' }],
    categories: ['performance'],
    lots: ['2406A'],
    mode: 'hybrid',
    resolvedAt: '2026-11-20T10:00:00.000+0000',
    closedBy: 'acc-closer',
    status: 'open',
    actor: null,
    reason: null,
    updatedAt: '2026-11-29T01:02:00.000Z',
    contentHash: 'c'.repeat(64),
    carriedFrom: null,
    ...over,
  };
}
