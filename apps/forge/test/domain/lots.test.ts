import { describe, expect, it } from 'vitest';
import { lotIndexRows, summarizeLots } from '../../src/domain/lots';
import type { FindingRow, LotIndexRow } from '../../src/ports';
import { record, triageProperty } from '../factories';

const row = (overrides: Partial<LotIndexRow>): LotIndexRow => ({
  issueKey: 'CORV-1',
  lot: 'A1',
  udiDi: null,
  categories: ['reliability'],
  receivedAt: '2026-11-10',
  outcome: 'COMPLAINT',
  ...overrides,
});

const finding = (overrides: Partial<FindingRow>): FindingRow => ({
  scanId: 's1',
  issueKey: 'CORV-9',
  position: 0,
  score: 50,
  verdict: 'possible',
  harmSignal: false,
  held: false,
  evidence: [],
  categories: [],
  lots: ['A1'],
  mode: 'hybrid',
  resolvedAt: null,
  closedBy: null,
  status: 'open',
  actor: null,
  reason: null,
  updatedAt: '2026-11-30T00:00:00.000Z',
  contentHash: null,
  carriedFrom: null,
  ...overrides,
});

const noDevices = { products: [], lots: [] };

describe('lotIndexRows', () => {
  it('merges the triage lots with the lots inside its UDIs and dedupes by lot', () => {
    const triage = triageProperty({
      lots: ['2406A', 'X9'],
      udis: [
        { issuer: 'GS1', di: '00850000000012', lot: '2406A', valid: true },
        { issuer: 'GS1', di: '00850000000029', lot: 'B7', valid: true },
        { issuer: 'GS1', di: '00850000000036', valid: true },
      ],
    });
    const rows = lotIndexRows(record({ issueKey: 'CORV-5', categories: ['performance'] }), triage);
    expect(rows.map((r) => [r.lot, r.udiDi])).toEqual([
      ['2406A', '00850000000012'],
      ['B7', '00850000000029'],
      ['X9', null],
    ]);
    expect(rows[0]).toMatchObject({
      issueKey: 'CORV-5',
      categories: ['performance'],
      outcome: 'COMPLAINT',
    });
  });

  it('gives no rows for a record with no lots, or no trusted triage', () => {
    expect(lotIndexRows(record(), triageProperty())).toEqual([]);
    expect(lotIndexRows(record(), null)).toEqual([]);
  });

  it('takes receivedAt from the day 0 of the record and keeps the outcome', () => {
    const rows = lotIndexRows(
      record({ dayZero: '2026-11-03', outcome: 'NOT_COMPLAINT' }),
      triageProperty({ lots: ['A1'] }),
    );
    expect(rows).toMatchObject([{ receivedAt: '2026-11-03', outcome: 'NOT_COMPLAINT' }]);
  });
});

describe('summarizeLots', () => {
  const rows = [
    row({ issueKey: 'CORV-1', lot: 'A1', receivedAt: '2026-11-05' }),
    row({ issueKey: 'CORV-2', lot: 'A1', receivedAt: '2026-11-20' }),
    row({ issueKey: 'CORV-3', lot: 'A1', receivedAt: '2026-11-12', udiDi: '00850000000012' }),
    row({ issueKey: 'CORV-4', lot: 'B2' }),
    row({ issueKey: 'CORV-5', lot: 'B2' }),
  ];

  it('turns the CAPA flag on at exactly the threshold', () => {
    const lots = summarizeLots({ rows, findings: [], threshold: 3, devices: noDevices });
    expect(lots.find((l) => l.lot === 'A1')).toMatchObject({ complaints: 3, considerCapa: true });
    expect(lots.find((l) => l.lot === 'B2')).toMatchObject({ complaints: 2, considerCapa: false });
    const two = summarizeLots({ rows, findings: [], threshold: 2, devices: noDevices });
    expect(two.find((l) => l.lot === 'B2')?.considerCapa).toBe(true);
  });

  it('does not count a NOT_COMPLAINT row', () => {
    const lots = summarizeLots({
      rows: [...rows, row({ issueKey: 'CORV-6', lot: 'B2', outcome: 'NOT_COMPLAINT' })],
      findings: [],
      threshold: 3,
      devices: noDevices,
    });
    expect(lots.find((l) => l.lot === 'B2')?.complaints).toBe(2);
  });

  it('counts findings only when open', () => {
    const lots = summarizeLots({
      rows,
      findings: [
        finding({ issueKey: 'CORV-9' }),
        finding({ issueKey: 'CORV-10', status: 'reopened' }),
        finding({ issueKey: 'CORV-11', status: 'dismissed' }),
        finding({ issueKey: 'CORV-12', lots: ['B2'] }),
      ],
      threshold: 3,
      devices: noDevices,
    });
    expect(lots.find((l) => l.lot === 'A1')?.openFindings).toBe(1);
    expect(lots.find((l) => l.lot === 'B2')?.openFindings).toBe(1);
  });

  it('adds the product, the UDI and the last day received', () => {
    const lots = summarizeLots({
      rows,
      findings: [],
      threshold: 3,
      devices: {
        products: [{ udiDi: '00850000000012', name: 'Corvane Pump', model: 'CP-1' }],
        lots: [{ lot: 'B2', udiDi: null, productName: 'Corvane Monitor', expiry: null }],
      },
    });
    expect(lots.find((l) => l.lot === 'A1')).toMatchObject({
      udiDi: '00850000000012',
      productName: 'Corvane Pump',
      lastReceived: '2026-11-20',
    });
    expect(lots.find((l) => l.lot === 'B2')).toMatchObject({
      udiDi: null,
      productName: 'Corvane Monitor',
    });
  });

  it('sorts CAPA lots first, then complaints descending, then lot', () => {
    const lots = summarizeLots({
      rows: [
        row({ issueKey: 'CORV-1', lot: 'C3' }),
        row({ issueKey: 'CORV-2', lot: 'B2' }),
        row({ issueKey: 'CORV-3', lot: 'A1' }),
        row({ issueKey: 'CORV-4', lot: 'B2' }),
        row({ issueKey: 'CORV-5', lot: 'Z9' }),
        row({ issueKey: 'CORV-6', lot: 'Z9' }),
        row({ issueKey: 'CORV-7', lot: 'Z9' }),
      ],
      findings: [],
      threshold: 3,
      devices: noDevices,
    });
    expect(lots.map((l) => l.lot)).toEqual(['Z9', 'B2', 'A1', 'C3']);
  });
});
