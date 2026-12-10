import { hashRecord } from '@nightround/contract/hash';
import { describe, expect, it } from 'vitest';
import { DECISION_SUPPORT } from '../../../src/domain/copy';
import { CLOCKS_NOTE } from '../../../src/services/actions/reporting';
import {
  complaintFile,
  findUnevaluated,
  MAX_RATIONALE_CHARS,
} from '../../../src/services/actions/requests';
import { actionDeps, doneScan, findingRow } from '../../action-helpers';
import { record, snapshot, triageProperty } from '../../factories';

describe('findUnevaluated (R4)', () => {
  async function seeded() {
    const f = actionDeps(8);
    await f.determinations.insert(record({ id: 'r1', issueKey: 'CORV-1', path: 'reviewer' }), 'h1');
    await f.determinations.insert(
      record({
        id: 'r2',
        issueKey: 'CORV-2',
        outcome: 'NOT_COMPLAINT',
        path: 'fast',
        triageMode: 'hybrid',
        reportabilityFlag: false,
        rationale: 'A how-to question.',
      }),
      'h2',
    );
    await f.determinations.insert(
      record({
        id: 'r3',
        issueKey: 'CORV-3',
        outcome: 'NOT_COMPLAINT',
        path: 'fast',
        triageMode: 'rules-only',
        reportabilityFlag: false,
        rationale: 'A how-to question.',
      }),
      'h3',
    );
    f.scans.rows.set('scan-4', doneScan());
    await f.findings.insert(findingRow('CORV-3', { score: 40 }));
    await f.findings.insert(findingRow('CORV-5', { score: 90, harmSignal: true }));
    f.search.hidden.add('CORV-8');
    return f;
  }

  it('lists closed requests never evaluated, findings first, as the user', async () => {
    const f = await seeded();
    const answer = await findUnevaluated({}, f.deps);
    expect(answer).toMatchObject({
      projectKey: 'CORV',
      days: 90,
      searched: 7,
      capped: false,
      evaluated: 2,
      latestRound: 4,
      more: 0,
      note: DECISION_SUPPORT,
    });
    expect(answer.items.map((i) => i.issueKey)).toEqual([
      'CORV-5',
      'CORV-3',
      'CORV-4',
      'CORV-6',
      'CORV-7',
    ]);
    expect(answer.items[0]?.finding).toEqual({
      round: 4,
      verdict: 'possible',
      harmSignal: true,
      held: false,
      quote: 'the alarm did not sound',
      status: 'open',
    });
    expect(answer.items[2]?.finding).toBeNull();
    expect(f.search.userJqls).toEqual([
      'project = "CORV" AND statusCategory = Done AND resolved >= -90d ORDER BY resolved DESC',
    ]);
  });

  it('takes days as a string and caps the search at 500', async () => {
    const f = actionDeps(501);
    const answer = await findUnevaluated({ days: '30', projectKey: 'corv' }, f.deps);
    expect(f.search.userJqls[0]).toContain('resolved >= -30d');
    expect(answer).toMatchObject({ searched: 500, capped: true, latestRound: null });
    expect(answer.items.length + answer.more).toBe(500);
  });
});

describe('complaintFile (R5)', () => {
  const triage = triageProperty({
    verdict: 'likely',
    score: 80,
    harmSignal: true,
    howTo: false,
    categories: ['performance'],
    evidence: [{ quote: 'alarm keeps going off', source: 'summary' }],
    lots: ['2406A'],
    udis: [{ issuer: 'GS1', di: '09520000123451', lot: '2406A', valid: true }],
  });

  async function seeded() {
    const f = actionDeps(6);
    f.issues.add(
      snapshot({
        key: 'CORV-2',
        projectKey: 'CORV',
        created: '2026-11-18T08:00:00.000+0000',
        status: { name: 'Resolved', category: 'done' },
        summary: 'Occlusion alarm keeps going off',
        description: 'My patient was admitted overnight. UDI (01)09520000123451(10)2406A',
        properties: { triage, determination: null, seed: null },
      }),
    );
    f.marks.triage.set('CORV-2', hashRecord(triage));
    await f.determinations.insert(
      record({
        id: 'r1',
        issueKey: 'CORV-2',
        outcome: 'NOT_COMPLAINT',
        path: 'fast',
        reportabilityFlag: false,
        rationale: 'Read as a how-to question.',
        dayZero: '2026-11-18',
        decidedAt: '2026-11-19T10:00:00.000Z',
      }),
      'h1',
    );
    await f.determinations.insert(
      record({
        id: 'r2',
        issueKey: 'CORV-2',
        dayZero: '2026-11-18',
        decidedAt: '2026-11-25T09:00:00.000Z',
        supersedesId: 'r1',
      }),
      'h2',
    );
    f.devices.info = {
      products: [{ udiDi: '09520000123451', name: 'Corvane Tidal', model: 'CT-1' }],
      lots: [
        {
          lot: '2406A',
          udiDi: '09520000123451',
          productName: 'Corvane Tidal',
          expiry: '2028-05-31',
        },
      ],
    };
    const lotRow = (issueKey: string, receivedAt: string) => ({
      issueKey,
      lot: '2406A',
      udiDi: '09520000123451',
      categories: ['performance' as const],
      receivedAt,
      outcome: 'COMPLAINT' as const,
    });
    f.lotIndex.rows = [
      lotRow('CORV-2', '2026-11-18'),
      lotRow('CORV-1', '2026-11-10'),
      lotRow('CORV-3', '2026-11-12'),
      lotRow('NRT-5', '2026-11-11'),
    ];
    f.search.hidden.add('CORV-3');
    f.scans.rows.set('scan-4', doneScan());
    await f.findings.insert(
      findingRow('CORV-2', { resolvedAt: '2026-11-19T11:00:00.000+0000', harmSignal: true }),
    );
    return f;
  }

  it('lays the request out as a file for an audit', async () => {
    const f = await seeded();
    const file = await complaintFile({ issueKey: ' corv-2' }, f.deps);
    expect(file).toMatchObject({
      issueKey: 'CORV-2',
      summary: 'Occlusion alarm keeps going off',
      status: 'Resolved',
      determination: {
        outcome: 'COMPLAINT',
        path: 'reviewer',
        decidedBy: 'Rae Reviewer',
        dayZero: '2026-11-18',
        daysSinceDayZero: 12,
        reportabilityNeeded: true,
      },
      triage: {
        verdict: 'likely',
        harmSignal: true,
        quotes: [{ quote: 'alarm keeps going off', source: 'summary' }],
      },
      devices: {
        source: 'triage',
        udis: [{ issuer: 'GS1', di: '09520000123451', lot: '2406A', valid: true }],
        lots: [
          {
            lot: '2406A',
            udiDi: '09520000123451',
            productName: 'Corvane Tidal',
            expiry: '2028-05-31',
          },
        ],
      },
      sameLot: [
        { issueKey: 'CORV-1', summary: 'Request 1', lot: '2406A', receivedAt: '2026-11-10' },
      ],
      sameLotMore: 0,
      nightRounds: [{ round: 4, status: 'open', harmSignal: true, carriedFrom: null }],
      note: `${CLOCKS_NOTE} ${DECISION_SUPPORT}`,
    });
    // Spec 2026-12-11: the clocks of the current determination, none decided yet.
    expect(file.clocks.map((c) => [c.regime, c.rule, c.due, c.status])).toEqual([
      ['FDA', '21 CFR 803.50(a)', '2026-12-18', 'due'],
      ['FDA', '21 CFR 803.53', '2026-11-25', 'overdue'],
      ['EU_MDR', 'Art. 87(3)', '2026-12-03', 'due'],
      ['EU_MDR', 'Art. 87(4)', '2026-11-20', 'overdue'],
    ]);
    expect(file.reportability.map((r) => [r.regime, r.outcome])).toEqual([
      ['FDA', 'NONE'],
      ['EU_MDR', 'NONE'],
    ]);
    expect(file.revisions.map((r) => [r.outcome, r.decidedAt])).toEqual([
      ['NOT_COMPLAINT', '2026-11-19T10:00:00.000Z'],
      ['COMPLAINT', '2026-11-25T09:00:00.000Z'],
    ]);
    expect(file.timeline.map((e) => e.event)).toEqual([
      'Request created',
      'Recorded NOT_COMPLAINT (fast path)',
      'Closed',
      'Recorded COMPLAINT (reviewer path)',
    ]);
  });

  it('shows each reportability decision in the timeline and the current one per regime, its rationale cut', async () => {
    const f = await seeded();
    await f.reportability.insert({
      id: 'rd-1',
      issueKey: 'CORV-2',
      determinationId: 'r2',
      regime: 'FDA',
      outcome: 'NOT_REPORTABLE',
      reportedOn: null,
      reference: null,
      rationale: 'z'.repeat(1000),
      decidedBy: 'acc-reviewer',
      decidedAt: '2026-11-26T09:00:00.000Z',
    });
    const file = await complaintFile({ issueKey: 'CORV-2' }, f.deps);
    expect(file.timeline.map((e) => e.event)).toContain(
      'Recorded FDA reportability: NOT_REPORTABLE',
    );
    expect(file.reportability[0]).toMatchObject({
      regime: 'FDA',
      outcome: 'NOT_REPORTABLE',
      decidedBy: 'Rae Reviewer',
    });
    expect(file.reportability[0]?.rationale).toHaveLength(MAX_RATIONALE_CHARS);
    expect(file.clocks.filter((c) => c.regime === 'FDA').every((c) => c.status === 'closed')).toBe(
      true,
    );
  });

  it('gives no clocks for a request that is not a flagged complaint', async () => {
    const f = await seeded();
    await f.determinations.insert(
      record({
        id: 'r3',
        issueKey: 'CORV-2',
        outcome: 'NOT_COMPLAINT',
        reportabilityFlag: false,
        rationale: 'Revised: a how-to question.',
        decidedAt: '2026-11-27T09:00:00.000Z',
        supersedesId: 'r2',
      }),
      'h3',
    );
    const file = await complaintFile({ issueKey: 'CORV-2' }, f.deps);
    expect(file).toMatchObject({ clocks: [], reportability: [], note: DECISION_SUPPORT });
  });

  it('M3: cuts the rationale to 300 characters, like a quote', async () => {
    const f = await seeded();
    await f.determinations.insert(
      record({
        id: 'r3',
        issueKey: 'CORV-2',
        dayZero: '2026-11-18',
        decidedAt: '2026-11-26T09:00:00.000Z',
        supersedesId: 'r2',
        rationale: 'x'.repeat(2000),
      }),
      'h3',
    );
    const file = await complaintFile({ issueKey: 'CORV-2' }, f.deps);
    expect(MAX_RATIONALE_CHARS).toBe(300);
    expect(file.determination?.rationale).toHaveLength(MAX_RATIONALE_CHARS);
  });

  it('orders the timeline by instant across UTC offsets, and gives each time in UTC (final review I1)', async () => {
    const f = await seeded();
    // Jira gives `created` in the caller's offset; 16:00 at +0700 is 09:00 UTC, before the 10:00 UTC
    // record, although it sorts after it as text.
    f.issues.add(
      snapshot({
        key: 'CORV-2',
        projectKey: 'CORV',
        created: '2026-11-19T16:00:00.000+0700',
        status: { name: 'Resolved', category: 'done' },
        summary: 'Occlusion alarm keeps going off',
        description: 'My patient was admitted overnight. UDI (01)09520000123451(10)2406A',
        properties: { triage, determination: null, seed: null },
      }),
    );
    const file = await complaintFile({ issueKey: 'CORV-2' }, f.deps);
    expect(file.timeline).toEqual([
      { at: '2026-11-19T09:00:00.000Z', event: 'Request created' },
      { at: '2026-11-19T10:00:00.000Z', event: 'Recorded NOT_COMPLAINT (fast path)' },
      { at: '2026-11-19T11:00:00.000Z', event: 'Closed' },
      { at: '2026-11-25T09:00:00.000Z', event: 'Recorded COMPLAINT (reviewer path)' },
    ]);
  });

  it('never returns the description, a comment, a hidden neighbour or an account ID (Review Focus 1, 3)', async () => {
    const f = await seeded();
    const json = JSON.stringify(await complaintFile({ issueKey: 'CORV-2' }, f.deps));
    expect(json).not.toContain('admitted overnight');
    expect(json).not.toContain('CORV-3');
    expect(json).not.toContain('NRT-5');
    expect(json).not.toContain('acc-');
    expect(f.issues.reads).toEqual([{ key: 'CORV-2', as: 'user' }]);
  });

  it('parses the devices from the text when no trusted triage names them', async () => {
    const f = await seeded();
    f.marks.triage.delete('CORV-2');
    const file = await complaintFile({ issueKey: 'CORV-2' }, f.deps);
    expect(file.triage).toBeNull();
    expect(file.devices.source).toBe('text');
    expect(file.devices.lots.map((l) => l.lot)).toEqual(['2406A']);
  });

  it('answers a hidden request exactly as a missing one', async () => {
    const f = await seeded();
    f.search.hidden.add('CORV-2');
    await expect(complaintFile({ issueKey: 'CORV-2' }, f.deps)).rejects.toThrow(
      'You cannot view CORV-2, or it does not exist.',
    );
    await expect(complaintFile({ issueKey: 'CORV-77' }, f.deps)).rejects.toThrow(
      'You cannot view CORV-77, or it does not exist.',
    );
  });

  it('stays within 60,000 characters with 200 rounds and 200 revisions, and counts what it cut (R1)', async () => {
    const f = await seeded();
    for (let n = 1; n <= 200; n++) {
      f.scans.rows.set(`s${n}`, doneScan({ id: `s${n}`, seq: 100 + n }));
      await f.findings.insert(
        findingRow('CORV-2', {
          scanId: `s${n}`,
          evidence: [{ quote: 'q'.repeat(300), source: 'comment:10000000' }],
          status: 'dismissed',
          actor: 'acc-reviewer',
          reason: 'r'.repeat(300),
          updatedAt: new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString(),
        }),
      );
      await f.determinations.insert(
        record({
          id: `rev${n}`,
          issueKey: 'CORV-2',
          dayZero: '2026-11-18',
          decidedAt: new Date(Date.UTC(2026, 5, 1) + n * 86_400_000).toISOString(),
        }),
        `hash${n}`,
      );
    }
    const file = await complaintFile({ issueKey: 'CORV-2' }, f.deps);
    expect(JSON.stringify(file).length).toBeLessThanOrEqual(60_000);
    expect(file.nightRounds.length).toBeLessThanOrEqual(50);
    expect(file.nightRounds.length + file.nightRoundsMore).toBe(201);
    expect(file.nightRoundsMore).toBeGreaterThan(0);
    expect(file.nightRounds[0]?.round).toBe(300);
    expect(file.revisions.length).toBeLessThanOrEqual(50);
    expect(file.revisions.length + file.revisionsMore).toBe(202);
    expect(file.revisionsMore).toBeGreaterThan(0);
    // The newest are kept, oldest first.
    expect(file.revisions.at(-1)?.decidedAt).toBe(
      new Date(Date.UTC(2026, 5, 1) + 200 * 86_400_000).toISOString(),
    );
    expect(file.timeline.length).toBeLessThanOrEqual(50);
    expect(file.timelineMore).toBeGreaterThan(0);
  });
});
