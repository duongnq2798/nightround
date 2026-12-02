import { describe, expect, it } from 'vitest';
import {
  candidatePolicy,
  carriedDismissal,
  closedJql,
  effectiveStatus,
  findingFrom,
  isHeldForPerson,
  mapLimit,
  orderFindings,
  STALE_SCAN_MS,
  scanJql,
} from '../../src/domain/night-round';
import type { FindingRow, ScanIssue, ScanRow } from '../../src/ports';
import { record, snapshot, triageResult } from '../factories';

const issue: ScanIssue = {
  ...snapshot({ key: 'CORV-7', projectKey: 'CORV' }),
  resolved: '2026-11-01',
};

const finding = (overrides: Partial<FindingRow>): FindingRow => ({
  scanId: 's1',
  issueKey: 'CORV-1',
  position: 0,
  score: 50,
  verdict: 'possible',
  harmSignal: false,
  held: false,
  evidence: [],
  categories: [],
  lots: [],
  mode: 'hybrid',
  resolvedAt: null,
  closedBy: null,
  status: 'open',
  actor: null,
  reason: null,
  updatedAt: '2026-11-30T03:00:00.000Z',
  contentHash: null,
  carriedFrom: null,
  ...overrides,
});

describe('scanJql', () => {
  it('builds the closed-requests query', () => {
    expect(scanJql('CORV', 90)).toBe(
      'project = "CORV" AND statusCategory = Done AND resolved >= -90d ORDER BY resolved DESC',
    );
  });
  it('refuses a bad key or window', () => {
    expect(() => scanJql('corv', 90)).toThrow();
    expect(() => scanJql('CORV; DROP', 90)).toThrow();
    expect(() => scanJql('CORV', 45)).toThrow();
  });
});

describe('candidatePolicy', () => {
  it('reads an undecided request when the rules flag it', () => {
    expect(candidatePolicy(undefined)).toBe('when-flagged');
  });
  it('keeps a reviewer decision and a hybrid fast one', () => {
    expect(candidatePolicy(record({ path: 'reviewer' }))).toBe('evaluated');
    expect(candidatePolicy(record({ path: 'fast', triageMode: 'hybrid' }))).toBe('evaluated');
  });
  it('asks the LLM about a fast decision made on the rules alone', () => {
    expect(candidatePolicy(record({ path: 'fast', triageMode: 'rules-only' }))).toBe('always');
  });
});

describe('findingFrom', () => {
  const base = {
    scanId: 's1',
    issue,
    position: 4,
    lots: ['A1', 'A1', 'B2'],
    closedBy: 'acc-1',
    contentHash: 'c'.repeat(64),
  };
  it('makes no finding for unlikely', () => {
    const result = triageResult({ verdict: 'unlikely' });
    expect(findingFrom({ ...base, result, now: 'n' })).toBeNull();
  });
  it('keeps three evidence items of at most 300 characters, open, with lots deduped', () => {
    const evidence = Array.from({ length: 5 }, () => ({
      quote: 'x'.repeat(400),
      source: 'summary',
    }));
    const row = findingFrom({
      ...base,
      result: triageResult({ evidence }),
      now: '2026-12-01T00:00:00.000Z',
    });
    expect(row?.evidence).toHaveLength(3);
    expect(row?.evidence.every((e) => e.quote.length <= 300)).toBe(true);
    expect(row).toMatchObject({
      status: 'open',
      issueKey: 'CORV-7',
      position: 4,
      lots: ['A1', 'B2'],
      resolvedAt: '2026-11-01',
      closedBy: 'acc-1',
      actor: null,
      reason: null,
    });
  });
});

describe('findingFrom and the content hash (R15)', () => {
  it('keeps the hash the scan read, and starts uncarried', () => {
    const row = findingFrom({
      scanId: 's1',
      issue,
      position: 4,
      lots: [],
      closedBy: null,
      contentHash: 'c'.repeat(64),
      result: triageResult(),
      now: '2026-12-01T00:00:00.000Z',
    });
    expect(row).toMatchObject({ contentHash: 'c'.repeat(64), carriedFrom: null, status: 'open' });
  });
});

describe('carriedDismissal (Review Focus 5)', () => {
  const HASH = 'c'.repeat(64);
  const dismissed = (seq: number, over: Partial<FindingRow> = {}) => ({
    seq,
    row: finding({
      scanId: `s${seq}`,
      issueKey: 'CORV-7',
      status: 'dismissed',
      actor: 'acc-reviewer',
      reason: 'Duplicate of CORV-6',
      updatedAt: '2026-11-30T09:00:00.000Z',
      contentHash: HASH,
      carriedFrom: null,
      ...over,
    }),
  });

  it('carries the newest earlier dismissal when the text is unchanged', () => {
    expect(carriedDismissal([dismissed(3)], 4, HASH)).toEqual({
      status: 'dismissed',
      actor: 'acc-reviewer',
      reason: 'Duplicate of CORV-6',
      updatedAt: '2026-11-30T09:00:00.000Z',
      carriedFrom: 3,
    });
  });

  it('keeps the first round’s number when a dismissal is carried twice', () => {
    expect(carriedDismissal([dismissed(4, { carriedFrom: 3 })], 5, HASH)?.carriedFrom).toBe(3);
  });

  it('leaves the finding open when the text changed', () => {
    expect(carriedDismissal([dismissed(3)], 4, 'd'.repeat(64))).toBeNull();
  });

  it('never carries a Plan 4 row, which has no stored hash', () => {
    expect(carriedDismissal([dismissed(3, { contentHash: null })], 4, HASH)).toBeNull();
  });

  it('reads only the newest earlier round: a reopen there means open now', () => {
    const history = [dismissed(2), dismissed(3, { status: 'reopened', reason: null })];
    expect(carriedDismissal(history, 4, HASH)).toBeNull();
  });

  it('ignores the current round and later ones (a batch that runs twice)', () => {
    expect(carriedDismissal([dismissed(4), dismissed(5)], 4, HASH)).toBeNull();
  });
});

describe('isHeldForPerson', () => {
  const lifted = {
    mode: 'hybrid',
    harmSignal: true,
    llmVerdict: 'unlikely',
    verdict: 'possible',
  } as const;
  it('is true for harm the floor lifted from the model unlikely', () => {
    expect(isHeldForPerson(triageResult(lifted))).toBe(true);
  });
  it('is false for a lift by the rules, a rules-only result or a model possible', () => {
    expect(isHeldForPerson(triageResult({ ...lifted, harmSignal: false }))).toBe(false);
    expect(isHeldForPerson(triageResult({ ...lifted, mode: 'rules-only', llmVerdict: null }))).toBe(
      false,
    );
    expect(isHeldForPerson(triageResult({ ...lifted, llmVerdict: 'possible' }))).toBe(false);
    expect(isHeldForPerson(triageResult({ ...lifted, verdict: 'likely' }))).toBe(false);
  });
  it('marks the finding', () => {
    const base = {
      scanId: 's1',
      issue,
      position: 0,
      lots: [],
      closedBy: null,
      contentHash: 'c'.repeat(64),
      now: 'n',
    };
    expect(findingFrom({ ...base, result: triageResult(lifted) })?.held).toBe(true);
    expect(findingFrom({ ...base, result: triageResult() })?.held).toBe(false);
  });
});

describe('orderFindings', () => {
  it('puts held findings after every other one, each part in the old order', () => {
    const rows = [
      finding({ issueKey: 'H1', score: 90, harmSignal: true, held: true }),
      finding({ issueKey: 'N1', score: 25 }),
      finding({ issueKey: 'H2', score: 95, harmSignal: true, held: true }),
      finding({ issueKey: 'N2', score: 40, harmSignal: true }),
    ];
    expect(orderFindings(rows).map((r) => r.issueKey)).toEqual(['N2', 'N1', 'H2', 'H1']);
  });
  it('puts harm first, then score, then position', () => {
    const rows = [
      finding({ issueKey: 'A', score: 90 }),
      finding({ issueKey: 'B', score: 30, harmSignal: true }),
      finding({ issueKey: 'D', score: 60, position: 5 }),
      finding({ issueKey: 'C', score: 60, position: 2 }),
    ];
    expect(orderFindings(rows).map((r) => r.issueKey)).toEqual(['B', 'A', 'C', 'D']);
  });
});

describe('effectiveStatus', () => {
  const scan = { status: 'running', updatedAt: '2026-11-30T03:00:00.000Z' } as ScanRow;
  const at = (ms: number) => new Date(Date.parse(scan.updatedAt) + ms);
  it('reads a stale running scan as partial', () => {
    expect(effectiveStatus(scan, at(STALE_SCAN_MS))).toBe('running');
    expect(effectiveStatus(scan, at(STALE_SCAN_MS + 1))).toBe('partial');
  });
  it('leaves other statuses alone', () => {
    expect(effectiveStatus({ ...scan, status: 'done' }, at(STALE_SCAN_MS * 9))).toBe('done');
  });
});

describe('mapLimit', () => {
  it('never runs more than the limit at once and keeps the order', async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapLimit([5, 1, 4, 2, 3, 6, 7], 3, async (n) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, n));
      inFlight -= 1;
      return n * 2;
    });
    expect(out).toEqual([10, 2, 8, 4, 6, 12, 14]);
    expect(peak).toBe(3);
  });
  it('starts no new item after one fails, and rejects with the first error', async () => {
    const started: number[] = [];
    await expect(
      mapLimit([1, 2, 3, 4, 5, 6, 7, 8], 2, async (n) => {
        started.push(n);
        await new Promise((r) => setTimeout(r, n === 1 ? 20 : 2));
        if (n === 2) throw new Error('first');
        if (n === 1) throw new Error('second');
        return n;
      }),
    ).rejects.toThrow('first');
    expect(started).toEqual([1, 2]);
  });
  it('rejects when one item throws', async () => {
    await expect(
      mapLimit([1, 2, 3], 2, async (n) => {
        if (n === 2) throw new Error('boom');
        return n;
      }),
    ).rejects.toThrow('boom');
  });
});

describe('closedJql (R4)', () => {
  it('builds the scan’s query for any window of 1 to 365 days', () => {
    expect(closedJql('CORV', 14)).toBe(
      'project = "CORV" AND statusCategory = Done AND resolved >= -14d ORDER BY resolved DESC',
    );
    expect(scanJql('CORV', 90)).toBe(closedJql('CORV', 90));
  });
  it('refuses a bad key or window before any search', () => {
    for (const days of [0, 366, 1.5]) expect(() => closedJql('CORV', days)).toThrow();
    expect(() => closedJql('CORV" OR project = "X', 30)).toThrow();
  });
});
