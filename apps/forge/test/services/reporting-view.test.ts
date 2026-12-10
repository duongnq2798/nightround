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
  it('lists every viewable complaint with an open clock, overdue at the top, nearest due first', async () => {
    const f = setup();
    const add = (id: string, issueKey: string, dayZero: string, over = {}) =>
      f.determinations.insert(record({ id, issueKey, dayZero, ...over }), id);
    await add('r1', 'CORV-1', '2026-11-29'); // Art. 87(4) due 2026-12-01
    await add('r2', 'CORV-2', '2026-11-20'); // Art. 87(4) overdue since 2026-11-22
    await add('r3', 'CORV-3', '2026-11-28'); // Art. 87(4) due today, 2026-11-30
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
    expect(page.more).toBe(0);
    expect(
      page.rows.map((r) => [
        r.issueKey,
        r.summary,
        r.nearest.rule,
        r.nearest.due,
        r.nearest.status,
      ]),
    ).toEqual([
      ['CORV-2', 'Request 2', 'Art. 87(4)', '2026-11-22', 'overdue'],
      ['CORV-3', 'Request 3', 'Art. 87(4)', '2026-11-30', 'due-today'],
      ['CORV-1', 'Request 1', 'Art. 87(4)', '2026-12-01', 'due'],
    ]);
    expect(page.rows[0]).toMatchObject({ dayZero: '2026-11-20', openClocks: 4 });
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
      ['CORV-1', '21 CFR 803.53', 2],
    ]);
  });

  it('lists nothing for a project Nightround does not protect, and reads nothing', async () => {
    const f = setup();
    await f.determinations.insert(record({ id: 'r1', issueKey: 'NRT-1' }), 'r1');
    expect(await getReporting({ ...ctx, projectKey: 'NRT' }, f.deps)).toEqual({
      rows: [],
      more: 0,
    });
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
