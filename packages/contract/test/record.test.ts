import { DeterminationRecordSchema, TriagePropertySchema } from '@nightround/contract';
import { determinationHash, hashRecord } from '@nightround/contract/hash';
import { describe, expect, it } from 'vitest';

const record = {
  id: 'rec-1',
  issueKey: 'NRT-12',
  outcome: 'COMPLAINT',
  allegationQuote: 'the cartridge leaked',
  categories: ['performance'],
  ae: { death: 'NO', seriousInjury: 'UNKNOWN', malfunction: 'YES' },
  dayZero: '2026-11-14',
  dayZeroSource: 'Ticket created',
  rationale: null,
  reportabilityFlag: true,
  path: 'reviewer',
  triageMode: 'hybrid',
  decidedBy: '712020:reviewer',
  decidedAt: '2026-11-30T10:00:00.000Z',
  supersedesId: null,
} as const;

describe('DeterminationRecordSchema', () => {
  it('accepts a full record', () => {
    expect(DeterminationRecordSchema.safeParse(record).success).toBe(true);
  });
  it('rejects an unknown key', () => {
    expect(DeterminationRecordSchema.safeParse({ ...record, note: 'x' }).success).toBe(false);
  });
  it('rejects a record without supersedesId', () => {
    const { supersedesId: _unused, ...rest } = record;
    expect(DeterminationRecordSchema.safeParse(rest).success).toBe(false);
  });
});

describe('determinationHash', () => {
  it('is the hash of the canonical record, whatever the key order', () => {
    const reordered = Object.fromEntries(Object.entries(record).reverse());
    expect(determinationHash(record)).toBe(hashRecord(record));
    expect(determinationHash(reordered as typeof record)).toBe(determinationHash(record));
  });
  it('changes when any field changes', () => {
    expect(determinationHash({ ...record, outcome: 'NOT_COMPLAINT' })).not.toBe(
      determinationHash(record),
    );
    expect(determinationHash({ ...record, dayZero: '2026-11-13' })).not.toBe(
      determinationHash(record),
    );
  });
  it('throws on a record that is not valid', () => {
    expect(() => determinationHash({ ...record, outcome: 'MAYBE' } as never)).toThrow();
  });
});

describe('TriagePropertySchema optional fields', () => {
  const triage = {
    schemaVersion: 1,
    verdict: 'unlikely',
    score: 0,
    harmSignal: false,
    howTo: true,
    categories: [],
    evidence: [],
    ae: null,
    udis: [],
    lots: [],
    rulesVersion: '1.1.0',
    model: 'claude-haiku-5-5',
    mode: 'hybrid',
    at: '2026-11-30T10:00:00.000Z',
  };
  it('still accepts a property without them', () => {
    expect(TriagePropertySchema.safeParse(triage).success).toBe(true);
  });
  it('accepts a content hash and a rationale', () => {
    const value = { ...triage, contentHash: 'a'.repeat(64), rationale: 'A how-to question.' };
    expect(TriagePropertySchema.safeParse(value).success).toBe(true);
  });
  it('rejects a content hash that is not 64 lowercase hex characters', () => {
    expect(TriagePropertySchema.safeParse({ ...triage, contentHash: 'ABC' }).success).toBe(false);
  });
});
