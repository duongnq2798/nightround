import { extractDeviceIdentifiers, findLotMentions } from '@nightround/udi';
import { describe, expect, it } from 'vitest';

describe('findLotMentions', () => {
  it.each([
    ['Lot 2406A is affected', ['2406A']],
    ['lot no. 2406a', ['2406A']],
    ['LOT: 2406A and batch #B-7781', ['2406A', 'B-7781']],
    ['lot number 123', ['123']],
  ])('finds lots in %s', (text, expected) => {
    expect(findLotMentions(text)).toEqual(expected);
  });

  it.each(['a lot of alarms', 'the pilot 2406A', 'lot 12'])('ignores %s', (text) => {
    expect(findLotMentions(text)).toEqual([]);
  });

  it('does not backtrack on a long run of whitespace after lot', () => {
    const text = `lot${' '.repeat(20000)}!`;
    const start = performance.now();
    expect(findLotMentions(text)).toEqual([]);
    expect(performance.now() - start).toBeLessThan(250);
  });
});

describe('extractDeviceIdentifiers', () => {
  it('merges UDI lots with free-text lots without duplicates', () => {
    const result = extractDeviceIdentifiers(
      'UDI (01)09520000123451(10)2406A, customer also wrote Lot 2406A and +H123CRVPULSE020/$$70917BK',
      { referenceYear: 2026 },
    );
    expect(result.udis.map((u) => u.issuer)).toEqual(['GS1', 'HIBCC']);
    expect(result.lots).toEqual(['2406A', '0917B']);
  });

  it('de-duplicates a HIBCC code repeated in the text', () => {
    const code = '+H123CRVTIDAL010/$$72406AT';
    expect(extractDeviceIdentifiers(`${code} ${code}`).udis).toHaveLength(1);
  });
});
