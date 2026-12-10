import { describe, expect, it } from 'vitest';
import type { ReportabilityDecision } from '../../src/domain/reporting';
import { parseSettings } from '../../src/domain/settings';
import { getReporting, MAX_REPORTING_ROWS } from '../../src/services/reporting-view';
import { record, snapshot } from '../factories';
import { fakeDeps } from '../fakes';

const ctx = { projectKey: 'CORV', accountId: 'acc-agent' };

/** CORV protected; CORV-1..6 visible to the caller; today is 2026-11-30. */
function setup() {
  const f = fakeDeps();
  f.settings.value = parseSettings({ protectedProjects: ['CORV'], reviewers: ['acc-reviewer'] });
  f.search.issues = Array.from({ length: 6 }, (_, i) => ({
    ...snapshot({ key: `CORV-${i + 1}`, projectKey: 'CORV', summary: `Request ${i + 1}` }),
    resolved: null,
  }));
  return f;
}

const decision = (over: Partial<ReportabilityDecision>): ReportabilityDecision => ({
  id: 'rd-1',
  issueKey: 'CORV-1',
  determinationId: 'r1',
  regime: 'EU_MDR',
  outcome: 'NOT_APPLICABLE',
  reportedOn: null,
  reference: null,
  rationale: null,
  decidedBy: 'acc-reviewer',
  decidedAt: '2026-11-29T10:00:00.000Z',
  ...over,
});

describe('getReporting: the Reporting tab (spec 2026-12-11)', () => {
  it('lists every viewable complaint with an open clock, overdue at the top, nearest unconditional deadline first', async () => {
    const f = setup();
    const add = (id: string, issueKey: string, dayZero: string, over = {}) =>
      f.determinations.insert(record({ id, issueKey, dayZero, ...over }), id);
    // Fix round 1, B1: the conditional Art. 87(4) and 803.53 never set the nearest deadline.
    await add('r1', 'CORV-1', '2026-11-29'); // Art. 87(3) due 2026-12-14
    await add('r2', 'CORV-2', '2026-11-10'); // Art. 87(3) overdue since 2026-11-25
    await add('r3', 'CORV-3', '2026-11-15'); // Art. 87(3) due today, 2026-11-30
    await add('r4', 'CORV-4', '2026-11-25'); // every regime decided: closed
    await add('r5', 'CORV-5', '2026-11-25', {
      outcome: 'NOT_COMPLAINT',
      reportabilityFlag: false,
      rationale: 'A question.',
    });
    await add('r6', 'CORV-6', '2026-11-10'); // hidden from the caller
    await add('r7', 'NRT-1', '2026-11-10'); // another project
    f.search.hidden.add('CORV-6');
    await f.reportability.insert(decision({ id: 'd1', issueKey: 'CORV-4', determinationId: 'r4' }));
    await f.reportability.insert(
      decision({ id: 'd2', issueKey: 'CORV-4', determinationId: 'r4', regime: 'FDA' }),
    );

    const page = await getReporting(ctx, f.deps);
    expect(page).toMatchObject({ more: 0, truncated: false, today: '2026-11-30' });
    expect(
      page.rows.map((r) => [
        r.issueKey,
        r.summary,
        r.nearest.rule,
        r.nearest.due,
        r.nearest.status,
      ]),
    ).toEqual([
      ['CORV-2', 'Request 2', 'Art. 87(3)', '2026-11-25', 'overdue'],
      ['CORV-3', 'Request 3', 'Art. 87(3)', '2026-11-30', 'due-today'],
      ['CORV-1', 'Request 1', 'Art. 87(3)', '2026-12-14', 'due'],
    ]);
    // 803.50(a) and Art. 87(3): the open clocks with no condition.
    expect(page.rows[0]).toMatchObject({ dayZero: '2026-11-10', openClocks: 2 });
    // I2: decisions are read for exactly the flagged complaints of the project.
    // N2: in the read's order, oldest day 0 first, with the tracked regimes passed to the read.
    expect(f.reportability.asked).toEqual([['CORV-2', 'CORV-6', 'CORV-3', 'CORV-4', 'CORV-1']]);
    expect(f.determinations.flaggedRegimes).toEqual([['FDA', 'EU_MDR']]);
  });

  it('shows only the clocks of the regimes the site tracks', async () => {
    const f = setup();
    f.settings.value.reportingRegimes = ['FDA'];
    await f.determinations.insert(
      record({ id: 'r1', issueKey: 'CORV-1', dayZero: '2026-11-20' }),
      'r1',
    );
    await f.determinations.insert(
      record({ id: 'r2', issueKey: 'CORV-2', dayZero: '2026-11-25' }),
      'r2',
    );
    // CORV-2: FDA decided, the EU MDR decision does not matter here.
    await f.reportability.insert(
      decision({ id: 'd1', issueKey: 'CORV-2', determinationId: 'r2', regime: 'FDA' }),
    );
    const page = await getReporting(ctx, f.deps);
    expect(page.rows.map((r) => [r.issueKey, r.nearest.rule, r.openClocks])).toEqual([
      ['CORV-1', '21 CFR 803.50(a)', 1],
    ]);
  });

  it("reads the clocks on the caller's local date within a day of UTC (I3)", async () => {
    const f = setup();
    await f.determinations.insert(
      record({ id: 'r1', issueKey: 'CORV-1', dayZero: '2026-11-15' }),
      'r1',
    );
    const ahead = await getReporting(ctx, f.deps, { localToday: '2026-12-01' });
    expect(ahead.today).toBe('2026-12-01');
    expect(ahead.rows[0]?.nearest).toMatchObject({ rule: 'Art. 87(3)', status: 'overdue' });
    const far = await getReporting(ctx, f.deps, { localToday: '2027-01-01' });
    expect(far.today).toBe('2026-11-30');
    expect(far.rows[0]?.nearest.status).toBe('due-today');
  });

  it('says when the project had more flagged complaints than one read takes (I2)', async () => {
    const f = setup();
    await f.determinations.insert(record({ id: 'r1', issueKey: 'CORV-1' }), 'r1');
    f.determinations.flaggedTruncated = true;
    expect((await getReporting(ctx, f.deps)).truncated).toBe(true);
  });

  it('lists nothing for a project Nightround does not protect, and reads nothing', async () => {
    const f = setup();
    await f.determinations.insert(record({ id: 'r1', issueKey: 'NRT-1' }), 'r1');
    expect(await getReporting({ ...ctx, projectKey: 'NRT' }, f.deps)).toEqual({
      rows: [],
      more: 0,
      truncated: false,
      today: '2026-11-30',
    });
    expect(f.reportability.asked).toEqual([]);
  });

  it('keeps at most the page limit and says how many more there are', async () => {
    const f = setup();
    f.search.issues = Array.from({ length: MAX_REPORTING_ROWS + 2 }, (_, i) => ({
      ...snapshot({ key: `CORV-${i + 1}`, projectKey: 'CORV', summary: `Request ${i + 1}` }),
      resolved: null,
    }));
    for (let i = 1; i <= MAX_REPORTING_ROWS + 2; i += 1) {
      await f.determinations.insert(record({ id: `r${i}`, issueKey: `CORV-${i}` }), `r${i}`);
    }
    const page = await getReporting(ctx, f.deps);
    expect(page.rows).toHaveLength(MAX_REPORTING_ROWS);
    expect(page.more).toBe(2);
  });
});
