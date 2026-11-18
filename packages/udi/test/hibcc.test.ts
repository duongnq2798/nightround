import { hibccCheckChar, hibccMmddyy, hibccMmyy, parseHibcc } from '@nightround/udi';
import { describe, expect, it } from 'vitest';

describe('HIBCC', () => {
  it('computes the mod-43 check character', () => {
    expect(hibccCheckChar('+H123CRVTIDAL010')).toBe('B');
    expect(hibccCheckChar('+H123CRVTIDAL010/$$72406A')).toBe('T');
  });

  it('parses a primary-only code', () => {
    const [udi] = parseHibcc('+H123CRVTIDAL010B');
    expect(udi).toMatchObject({ issuer: 'HIBCC', di: 'H123CRVTIDAL010', valid: true });
    expect(udi?.lot).toBeUndefined();
  });

  it('parses lot with no date ($$7)', () => {
    expect(parseHibcc('+H123CRVTIDAL010/$$72406AT')[0]).toMatchObject({
      lot: '2406A',
      valid: true,
    });
  });

  it('parses expiry YYMMDD and lot ($$3)', () => {
    expect(parseHibcc('+H123CRVTIDAL010/$$32805312406A1')[0]).toMatchObject({
      lot: '2406A',
      expiry: '2028-05-31',
      valid: true,
    });
  });

  it('parses a lot-only secondary ($)', () => {
    expect(parseHibcc('+H123CRVTIDAL010/$2406AQ')[0]).toMatchObject({ lot: '2406A', valid: true });
  });

  it('reports a wrong check character', () => {
    const [udi] = parseHibcc('+H123CRVTIDAL010/$$72406AX');
    expect(udi?.valid).toBe(false);
    expect(udi?.errors).toContain('HIBCC check character mismatch');
  });

  it('strips sentence punctuation around a code', () => {
    const [udi] = parseHibcc('Label shows +H123CRVPULSE020/$$70917BK, lot unclear');
    expect(udi).toMatchObject({ di: 'H123CRVPULSE020', lot: '0917B', valid: true });
  });

  it('prefers the valid reading when a trailing period could be a check character', () => {
    expect(parseHibcc('The label is +H123CRVTIDAL010B.')[0]?.valid).toBe(true);
  });

  it('rejects characters outside the HIBCC set', () => {
    expect(() => hibccCheckChar('abc')).toThrow(/Invalid HIBCC character/);
  });

  it('pins the MMYY and MMDDYY date helpers', () => {
    expect(hibccMmyy('0224')).toBe('2024-02-29');
    expect(hibccMmyy('1228')).toBe('2028-12-31');
    expect(hibccMmddyy('053128')).toBe('2028-05-31');
  });

  it('parses the MMYY expiry flag ($$0)', () => {
    const data = '+H123CRVTIDAL010/$$05282406A';
    expect(parseHibcc(data + hibccCheckChar(data))[0]).toMatchObject({
      lot: '2406A',
      expiry: '2028-05-31',
      valid: true,
    });
  });

  it('parses the MMYY expiry flag for a two-digit month starting with 1 ($$1)', () => {
    const data = '+H123CRVTIDAL010/$$12282406A';
    expect(parseHibcc(data + hibccCheckChar(data))[0]).toMatchObject({
      lot: '2406A',
      expiry: '2028-12-31',
      valid: true,
    });
  });

  it('parses the MMDDYY expiry flag ($$2)', () => {
    const data = '+H123CRVTIDAL010/$$20531282406A';
    expect(parseHibcc(data + hibccCheckChar(data))[0]).toMatchObject({
      lot: '2406A',
      expiry: '2028-05-31',
      valid: true,
    });
  });

  it('reports an invalid YYMMDD expiry month ($$3)', () => {
    const data = '+H123CRVTIDAL010/$$3281301';
    const [udi] = parseHibcc(data + hibccCheckChar(data));
    expect(udi?.valid).toBe(false);
    expect(udi?.errors).toContain('Invalid HIBCC expiry date');
  });

  it('reports an unsupported date format flag', () => {
    const data = '+H123CRVTIDAL010/$$52406A';
    const [udi] = parseHibcc(data + hibccCheckChar(data));
    expect(udi?.valid).toBe(false);
    expect(udi?.errors).toContainEqual(
      expect.stringContaining('Unsupported HIBCC date format flag'),
    );
  });

  it('cuts the lot at the first extra secondary delimiter', () => {
    const data = '+H123CRVTIDAL010/$$72406A/S12345';
    expect(parseHibcc(data + hibccCheckChar(data))[0]).toMatchObject({
      lot: '2406A',
      valid: true,
    });
  });

  it.each([
    ['(CODE)', '(+H123CRVTIDAL010/$$72406AT)'],
    ['"CODE"', '"+H123CRVTIDAL010/$$72406AT"'],
    ['UDI:CODE', 'UDI:+H123CRVTIDAL010/$$72406AT'],
  ])('reads a code written as %s', (_form, text) => {
    expect(parseHibcc(text)[0]).toMatchObject({
      di: 'H123CRVTIDAL010',
      lot: '2406A',
      valid: true,
    });
  });

  it('reads a fully lowercased code, uppercasing the lot and keeping raw as written', () => {
    const code = '+h123crvtidal010/$$72406at';
    expect(parseHibcc(code)[0]).toMatchObject({
      raw: code,
      di: 'H123CRVTIDAL010',
      lot: '2406A',
      valid: true,
    });
  });

  it('ignores lowercase prose that only looks like a code', () => {
    expect(parseHibcc('call +hello123 now')).toEqual([]);
  });

  it('reports an out-of-charset character in the lot and skips the check comparison', () => {
    const [udi] = parseHibcc('+H123CRVTIDAL010/$$72406A_T');
    expect(udi?.valid).toBe(false);
    expect(udi?.errors).toEqual(['Invalid HIBCC character "_"']);
  });

  it('de-duplicates a code repeated in the text', () => {
    const code = '+H123CRVTIDAL010/$$72406AT';
    expect(parseHibcc(`${code} and again ${code}`)).toHaveLength(1);
  });
});

describe('HIBCC serial secondary', () => {
  it('reads a /$+ secondary as a serial, not a lot', () => {
    const data = '+A123BJC5D6E71/$+SN12345';
    const [udi] = parseHibcc(data + hibccCheckChar(data));
    expect(udi).toMatchObject({
      di: 'A123BJC5D6E71',
      serial: 'SN12345',
      valid: true,
      errors: [],
    });
    expect(udi?.lot).toBeUndefined();
  });

  it('keeps a $$+ secondary unsupported', () => {
    const data = '+A123BJC5D6E71/$$+SN12345';
    const [udi] = parseHibcc(data + hibccCheckChar(data));
    expect(udi?.valid).toBe(false);
    expect(udi?.serial).toBeUndefined();
  });
});
