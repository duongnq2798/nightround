import { extractDeviceIdentifiers, findLotMentions, hibccCheckChar } from '@nightround/udi';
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

  it('does not backtrack on a long run of lot- repeats', () => {
    const text = 'lot-'.repeat(20000);
    const start = performance.now();
    findLotMentions(text);
    expect(performance.now() - start).toBeLessThan(200);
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

describe('extractDeviceIdentifiers does not read free-text lots inside a UDI', () => {
  it('keeps only the GS1 lot when the lot text starts with LOT', () => {
    expect(extractDeviceIdentifiers('(01)09520000123451(10)LOT2406A').lots).toEqual(['LOT2406A']);
  });

  it('does not add a lot that includes the HIBCC check character', () => {
    const data = '+H123CRVTIDAL010/$LOT1234';
    expect(extractDeviceIdentifiers(data + hibccCheckChar(data)).lots).toEqual(['LOT1234']);
  });

  it('blanks every occurrence of a repeated code', () => {
    const code = '(01)09520000123451(10)LOT2406A';
    expect(extractDeviceIdentifiers(`${code} then ${code}`).lots).toEqual(['LOT2406A']);
  });

  it('still finds a free-text lot next to a UDI', () => {
    expect(
      extractDeviceIdentifiers('(01)09520000123451(10)LOT2406A, customer wrote lot 7781B').lots,
    ).toEqual(['LOT2406A', '7781B']);
  });

  it('keeps the README example', () => {
    expect(extractDeviceIdentifiers('UDI (01)09520000123451(17)280531(10)2406A').lots).toEqual([
      '2406A',
    ]);
  });

  it('reads a HIBCC serial as a serial and adds no lot', () => {
    const data = '+A123BJC5D6E71/$+SN12345';
    expect(extractDeviceIdentifiers(data + hibccCheckChar(data))).toMatchObject({
      udis: [{ serial: 'SN12345' }],
      lots: [],
    });
  });

  it('blanks 20,000 repeated UDIs (about 620 KB) in under a second', () => {
    const text = '(01)09520000123451(10)LOT2406A '.repeat(20000);
    expect(text.length).toBe(620000);
    const start = performance.now();
    expect(extractDeviceIdentifiers(text).lots).toEqual(['LOT2406A']);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('blanks overlapping and distinct codes in one text', () => {
    const hibcc = '+H123CRVTIDAL010/$LOT1234';
    const text = `${hibcc}${hibccCheckChar(hibcc)} (01)09520000123451(10)LOT2406A lot 7781B`;
    expect(extractDeviceIdentifiers(text).lots).toEqual(['LOT2406A', 'LOT1234', '7781B']);
  });
});
