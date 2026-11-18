import { hibccCheckChar, parseHibcc } from '@nightround/udi';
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
});
