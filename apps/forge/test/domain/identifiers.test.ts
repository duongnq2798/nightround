import type { ParsedUdi } from '@nightround/udi';
import { describe, expect, it } from 'vitest';
import { capLots, contractIdentifiers, toUdiRef } from '../../src/domain/identifiers';

const parsed = (overrides: Partial<ParsedUdi> = {}): ParsedUdi => ({
  issuer: 'GS1',
  raw: '(01)09520000123451',
  di: '09520000123451',
  valid: true,
  errors: [],
  ...overrides,
});

describe('contractIdentifiers', () => {
  it('maps the demo UDI with its lot and expiry', () => {
    const ids = contractIdentifiers('Label: (01)09520000123451(17)271231(10)2406A', 2026);
    expect(ids.udis).toEqual([
      { issuer: 'GS1', di: '09520000123451', lot: '2406A', expiry: '2027-12-31', valid: true },
    ]);
    expect(ids.lots).toEqual(['2406A']);
  });
  it('uses the ticket year for two-digit expiry years', () => {
    expect(contractIdentifiers('(01)09520000123451(17)701231', 2026).udis[0]?.expiry).toBe(
      '2070-12-31',
    );
    expect(contractIdentifiers('(01)09520000123451(17)701231', 2010).udis[0]?.expiry).toBe(
      '1970-12-31',
    );
  });
  it('keeps at most five UDIs, valid ones first', () => {
    const invalid = [0, 2, 3, 4, 5, 6].map((d) => `(01)0952000012345${d}`);
    const ids = contractIdentifiers([...invalid, '(01)09520000123451'].join(' '), 2026);
    expect(ids.udis).toHaveLength(5);
    expect(ids.udis[0]).toMatchObject({ di: '09520000123451', valid: true });
    expect(ids.udis.slice(1).every((u) => !u.valid)).toBe(true);
  });
});

describe('toUdiRef', () => {
  it('drops a lot or serial longer than 40 characters but keeps the UDI', () => {
    const ref = toUdiRef(parsed({ lot: 'L'.repeat(41), serial: 'S1' }));
    expect(ref).toEqual({ issuer: 'GS1', di: '09520000123451', serial: 'S1', valid: true });
  });
  it('keeps an invalid reading, marked invalid, so the panel can show low confidence', () => {
    expect(toUdiRef(parsed({ issuer: 'HIBCC', di: 'H123ABC1', valid: false }))?.valid).toBe(false);
  });
  it('retries without an expiry the contract rejects', () => {
    expect(toUdiRef(parsed({ expiry: '2027-13-45' }))).toEqual({
      issuer: 'GS1',
      di: '09520000123451',
      valid: true,
    });
  });
  it('returns null for a device identifier over 40 characters', () => {
    expect(toUdiRef(parsed({ di: '9'.repeat(41) }))).toBeNull();
  });
});

describe('capLots', () => {
  it('keeps five lots of at most 40 characters', () => {
    expect(capLots(['A1', 'X'.repeat(41), 'B2', 'C3', 'D4', 'E5', 'F6'])).toEqual([
      'A1',
      'B2',
      'C3',
      'D4',
      'E5',
    ]);
  });
});
