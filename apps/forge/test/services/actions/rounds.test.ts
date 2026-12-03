import { describe, expect, it } from 'vitest';
import { DECISION_SUPPORT } from '../../../src/domain/copy';
import type { LotIndexRow } from '../../../src/ports';
import { capaRule, lotSummary, nightRoundResults } from '../../../src/services/actions/rounds';
import { actionDeps, doneScan, findingRow } from '../../action-helpers';

describe('nightRoundResults (R4)', () => {
  async function seeded() {
    const f = actionDeps(6);
    f.scans.rows.set('scan-4', doneScan({ skipped: 1, reviewed: 5 }));
    await f.findings.insert(findingRow('CORV-1'));
    await f.findings.insert(
      findingRow('CORV-2', {
        status: 'dismissed',
        actor: 'acc-reviewer',
        reason: 'Asked about a spare patch',
        carriedFrom: 3,
      }),
    );
    await f.findings.insert(findingRow('CORV-3'));
    f.search.hidden.add('CORV-3');
    return f;
  }

  it('returns the latest round’s findings the caller can view, with names and no account IDs', async () => {
    const f = await seeded();
    const answer = await nightRoundResults({}, f.deps);
    expect(answer).toMatchObject({
      projectKey: 'CORV',
      round: { scanId: 'scan-4', round: 4, status: 'done', reviewed: 5, skipped: 1 },
      notVisible: 1,
      more: 0,
      note: DECISION_SUPPORT,
    });
    expect(
      answer.findings.map((x) => [x.issueKey, x.status, x.handledByName, x.carriedFrom]),
    ).toEqual([
      ['CORV-1', 'open', null, null],
      ['CORV-2', 'dismissed', 'Rae Reviewer', 3],
    ]);
    expect(answer.findings[0]?.closedByName).toBe('Casey Closer');
    expect(JSON.stringify(answer)).not.toContain('acc-');
    expect(f.issues.nameReads.every((read) => read.as === 'user')).toBe(true);
  });

  it('answers for a named round, and refuses one it cannot show', async () => {
    const f = await seeded();
    expect((await nightRoundResults({ scanId: 'scan-4' }, f.deps)).round?.round).toBe(4);
    const refusal = 'That night round was not found. Leave scanId out for the latest round.';
    await expect(nightRoundResults({ scanId: 'nope' }, f.deps)).rejects.toThrow(refusal);
    f.scans.rows.set('scan-9', doneScan({ id: 'scan-9', seq: 9, projectKey: 'NRT' }));
    await expect(nightRoundResults({ scanId: 'scan-9' }, f.deps)).rejects.toThrow(refusal);
  });

  it('refuses a scanId of another protected project', async () => {
    const f = await seeded();
    f.settings.value.protectedProjects = ['CORV', 'NRT'];
    f.scans.rows.set('scan-9', doneScan({ id: 'scan-9', seq: 9, projectKey: 'NRT' }));
    await expect(
      nightRoundResults({ scanId: 'scan-4', projectKey: 'NRT' }, f.deps),
    ).rejects.toThrow('That night round was not found.');
  });

  it('answers only a caller who can browse the project (R4a)', async () => {
    const f = await seeded();
    const refusal = 'You cannot view project CORV, or Nightround has no round there.';
    f.search.hidden = new Set(f.search.issues.map((i) => i.key));
    await expect(nightRoundResults({}, f.deps)).rejects.toThrow(refusal);
    await expect(nightRoundResults({ scanId: 'scan-4' }, f.deps)).rejects.toThrow(refusal);
    f.search.hidden = new Set(['CORV-3']);
    expect((await nightRoundResults({}, f.deps)).round?.round).toBe(4);
    expect(f.search.userJqls.at(-1)).toBe('project = "CORV"');
  });

  it('says so before the first round', async () => {
    const f = actionDeps(2);
    const answer = await nightRoundResults({}, f.deps);
    expect(answer).toMatchObject({ round: null, findings: [], notVisible: 0 });
    expect(answer.note).toBe(`No night round has run in CORV yet. ${DECISION_SUPPORT}`);
  });

  it('stays within 60,000 characters with 60 worst-case findings (performance budget)', async () => {
    const f = actionDeps(60);
    for (const issue of f.search.issues) issue.summary = 'S'.repeat(255);
    f.scans.rows.set('scan-4', doneScan({ total: 60, candidates: 60 }));
    for (let n = 1; n <= 60; n++) {
      await f.findings.insert(
        findingRow(`CORV-${n}`, {
          evidence: [{ quote: 'q'.repeat(300), source: 'comment:10000000' }],
          categories: [
            'identity',
            'quality',
            'durability',
            'reliability',
            'usability',
            'safety',
            'performance',
          ],
          lots: Array.from({ length: 5 }, (_, i) => `${i}`.repeat(40)),
          status: 'dismissed',
          actor: 'acc-reviewer',
          reason: 'r'.repeat(300),
        }),
      );
    }
    const answer = await nightRoundResults({}, f.deps);
    expect(JSON.stringify(answer).length).toBeLessThanOrEqual(60_000);
    expect(answer.findings.length).toBeLessThanOrEqual(50);
    expect(answer.more).toBeGreaterThan(0);
    expect(answer.findings.length + answer.more).toBe(60);
  });
});

describe('lotSummary (R6)', () => {
  const row = (issueKey: string, lot: string, receivedAt: string): LotIndexRow => ({
    issueKey,
    lot,
    udiDi: lot === '2406A' ? '09520000123451' : null,
    categories: ['performance'],
    receivedAt,
    outcome: 'COMPLAINT',
  });

  async function seeded() {
    const f = actionDeps(6);
    f.lotIndex.rows = [
      row('CORV-1', '2406A', '2026-11-25'),
      row('CORV-2', '2406A', '2026-11-20'),
      row('CORV-3', '2406A', '2026-11-10'),
      row('CORV-4', '2406A', '2026-09-15'),
      row('CORV-5', '7781B', '2026-11-28'),
      row('CORV-6', '2406A', '2026-11-26'),
      row('NRT-9', '2406A', '2026-11-27'),
    ];
    f.search.hidden.add('CORV-6');
    const [template] = f.search.issues;
    if (!template) throw new Error('the fake has no issue to copy');
    f.search.issues.push({ ...template, key: 'NRT-9' });
    f.devices.info = {
      products: [{ udiDi: '09520000123451', name: 'Corvane Tidal', model: 'CT-1' }],
      lots: [{ lot: '2406A', udiDi: '09520000123451', productName: 'Corvane Tidal', expiry: null }],
    };
    f.scans.rows.set('scan-4', doneScan());
    await f.findings.insert(findingRow('CORV-1', { lots: ['2406A'] }));
    await f.findings.insert(findingRow('CORV-6', { lots: ['2406A'] }));
    return f;
  }

  it('counts complaints per lot in 30 days by default, flags CAPA and counts open findings', async () => {
    const f = await seeded();
    const answer = await lotSummary({}, f.deps);
    expect(answer).toMatchObject({ days: 30, lot: null, capaRule: capaRule(3), more: 0 });
    expect(answer.lots).toEqual([
      {
        lot: '2406A',
        udiDi: '09520000123451',
        productName: 'Corvane Tidal',
        complaints: 3,
        complaintsLast30Days: 3,
        considerCapa: true,
        openFindings: 1,
        lastReceived: '2026-11-25',
        requests: ['CORV-1', 'CORV-2', 'CORV-3'],
      },
      {
        lot: '7781B',
        udiDi: null,
        productName: null,
        complaints: 1,
        complaintsLast30Days: 1,
        considerCapa: false,
        openFindings: 0,
        lastReceived: '2026-11-28',
        requests: ['CORV-5'],
      },
    ]);
    expect(capaRule(3)).toBe(
      '“Consider CAPA” appears when a lot has 3 or more complaints in 30 days. It prompts a person to look; it is not a CAPA decision.',
    );
  });

  it('counts a longer window but keeps the 30-day flag, and filters by lot', async () => {
    const f = await seeded();
    const ninety = await lotSummary({ days: 90 }, f.deps);
    expect(ninety.lots[0]).toMatchObject({ lot: '2406A', complaints: 4, complaintsLast30Days: 3 });
    const one = await lotSummary({ lot: '7781b' }, f.deps);
    expect(one.lots.map((l) => l.lot)).toEqual(['7781B']);
    expect(JSON.stringify(ninety)).not.toContain('CORV-6');
    expect(JSON.stringify(ninety)).not.toContain('NRT-9');
  });
});
