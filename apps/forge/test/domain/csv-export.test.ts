import { describe, expect, it } from 'vitest';
import type { FindingView } from '../../src/api-types';
import { CSV_COLUMNS, findingsCsv } from '../../src/domain/csv-export';
import type { ScanRow } from '../../src/ports';

const scan: ScanRow = {
  id: 's1',
  seq: 12,
  projectKey: 'CORV',
  windowDays: 90,
  startedBy: 'acc-1',
  startedAt: '2026-11-30T00:00:00.000Z',
  finishedAt: null,
  status: 'done',
  issueIds: null,
  cursor: 0,
  total: 2,
  capped: false,
  reviewed: 2,
  evaluated: 0,
  candidates: 1,
  held: 0,
  skipped: 0,
  llmCalls: 0,
  error: null,
  updatedAt: '2026-11-30T00:00:00.000Z',
};

const view = (overrides: Partial<FindingView> = {}): FindingView => ({
  issueKey: 'CORV-7',
  summary: 'Pump alarm',
  resolvedAt: '2026-11-01',
  closedBy: 'acc-2',
  closedByName: 'Closer',
  verdict: 'likely',
  score: 80,
  harmSignal: true,
  held: false,
  quote: 'alarm went off',
  quoteSource: 'description',
  categories: ['performance', 'reliability'],
  lots: ['A1', 'B2'],
  mode: 'hybrid',
  status: 'open',
  actorName: null,
  reason: null,
  updatedAt: '2026-11-30T00:00:00.000Z',
  position: 0,
  carriedFrom: null,
  ...overrides,
});

describe('findingsCsv', () => {
  it('names the round a carried dismissal came from, and leaves the cell empty otherwise', () => {
    const lines = findingsCsv(scan, [
      view(),
      view({
        issueKey: 'CORV-13',
        status: 'dismissed',
        actorName: 'Rae Reviewer',
        reason: 'Spare part',
        carriedFrom: 11,
      }),
    ])
      .trimEnd()
      .split('\n');
    expect(lines[1]?.endsWith(',')).toBe(true);
    expect(lines[2]?.endsWith(',11')).toBe(true);
  });

  it('starts with the header row, in the documented order', () => {
    const header = findingsCsv(scan, [view()]).split('\n')[0];
    expect(header).toBe(CSV_COLUMNS.join(','));
    expect(header).toBe(
      'scan,key,summary,resolved,verdict,group,score,harm,categories,lots,quote,quote_source,mode,status,handled_by,reason,handled_at,carried_from',
    );
  });

  it('writes one row per finding', () => {
    const lines = findingsCsv(scan, [view()]).trimEnd().split('\n');
    expect(lines[1]).toBe(
      '12,CORV-7,Pump alarm,2026-11-01,likely,complaint,80,yes,performance; reliability,A1; B2,alarm went off,description,hybrid,open,,,,',
    );
  });

  it('puts a finding held for a person in the harm-held group', () => {
    const lines = findingsCsv(scan, [view({ held: true, verdict: 'possible' })])
      .trimEnd()
      .split('\n');
    expect(lines[1]).toContain(',possible,harm-held,');
  });

  it('escapes a summary that a spreadsheet would run as a formula', () => {
    const csv = findingsCsv(scan, [view({ summary: '=HYPERLINK("x")' })]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it('quotes a quote with a comma and a newline', () => {
    const csv = findingsCsv(scan, [view({ quote: 'a, b\nc' })]);
    expect(csv).toContain('"a, b\nc"');
  });

  it('names who handled a finding, when, and why it was dismissed', () => {
    const csv = findingsCsv(scan, [
      view({
        status: 'dismissed',
        actorName: 'Rae Reviewer',
        reason: 'Already handled',
        updatedAt: '2026-12-01T08:00:00.000Z',
      }),
    ]);
    expect(csv).toContain(',dismissed,Rae Reviewer,Already handled,2026-12-01T08:00:00.000Z');
  });

  it('is the header line only when there are no findings', () => {
    expect(findingsCsv(scan, [])).toBe(`${CSV_COLUMNS.join(',')}\n`);
  });
});
