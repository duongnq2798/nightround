import { gs1DateToIso, gtinCheckDigit, isValidGtin, parseGs1 } from '@nightround/udi';
import { describe, expect, it } from 'vitest';

describe('GTIN check digit', () => {
  it('computes the mod-10 check digit', () => {
    expect(gtinCheckDigit('0952000012345')).toBe(1);
    expect(gtinCheckDigit('0952000012346')).toBe(8);
  });
  it('validates 14-digit GTINs only', () => {
    expect(isValidGtin('09520000123451')).toBe(true);
    expect(isValidGtin('09520000123452')).toBe(false);
    expect(isValidGtin('0952000012345')).toBe(false);
  });
});

describe('GS1 dates', () => {
  it('treats day 00 as the last day of the month', () => {
    expect(gs1DateToIso('280200', 2026)).toBe('2028-02-29');
  });
  it('applies the GS1 century rule', () => {
    expect(gs1DateToIso('991231', 2026)).toBe('1999-12-31');
    expect(gs1DateToIso('751231', 2026)).toBe('2075-12-31');
    expect(gs1DateToIso('770101', 2026)).toBe('1977-01-01');
  });
  it('rejects impossible dates', () => {
    expect(gs1DateToIso('281301', 2026)).toBeNull();
    expect(gs1DateToIso('280230', 2026)).toBeNull();
  });
});

describe('parseGs1', () => {
  it('parses the human-readable form', () => {
    const [udi, ...rest] = parseGs1(
      'UDI on the box: (01)09520000123451(17)280531(10)2406A(21)TD0012345.',
      { referenceYear: 2026 },
    );
    expect(rest).toHaveLength(0);
    expect(udi).toMatchObject({
      issuer: 'GS1',
      di: '09520000123451',
      expiry: '2028-05-31',
      lot: '2406A',
      serial: 'TD0012345',
      valid: true,
      errors: [],
    });
  });

  it('tolerates spaces and keeps lot case as written', () => {
    const [udi] = parseGs1('label: (01) 09520000123451 (10) 2406a', { referenceYear: 2026 });
    expect(udi?.lot).toBe('2406a');
    expect(udi?.valid).toBe(true);
  });

  it('flags a wrong check digit instead of dropping the UDI', () => {
    const [udi] = parseGs1('(01)09520000123452(10)2406A');
    expect(udi?.valid).toBe(false);
    expect(udi?.errors).toContain('GTIN check digit mismatch');
  });

  it('flags an invalid expiry date', () => {
    const [udi] = parseGs1('(01)09520000123451(17)281301', { referenceYear: 2026 });
    expect(udi?.errors).toContain('Invalid expiry date');
  });

  it('parses a raw element string with a symbology identifier and GS separators', () => {
    const [udi] = parseGs1('scan: ]d2010952000012345117280531102406A\u001d21TD0012345', {
      referenceYear: 2026,
    });
    expect(udi).toMatchObject({ lot: '2406A', serial: 'TD0012345', expiry: '2028-05-31' });
  });

  it('ignores raw digit runs whose GTIN is invalid', () => {
    expect(parseGs1('call 0109520000123452 tomorrow')).toEqual([]);
  });

  it('deduplicates repeated UDIs and keeps different lots', () => {
    const one = '(01)09520000123451(10)2406A';
    expect(parseGs1(`${one} and again ${one}`)).toHaveLength(1);
    expect(parseGs1(`${one} and (01)09520000123468(10)0917B`)).toHaveLength(2);
  });
});
