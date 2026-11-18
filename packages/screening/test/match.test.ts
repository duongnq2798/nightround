import { findMatches, isNegated, LEXICON } from '@nightround/screening';
import { describe, expect, it } from 'vitest';

const seg = (text: string) => [{ source: 'description', text }];
const kinds = (text: string) =>
  findMatches(seg(text))
    .filter((m) => !m.negated)
    .map((m) => m.kind);

describe('lexicon', () => {
  it('uses global regexes only', () => {
    for (const entry of LEXICON) expect(entry.pattern.flags, entry.id).toContain('g');
  });
  it('has unique ids', () => {
    expect(new Set(LEXICON.map((e) => e.id)).size).toBe(LEXICON.length);
  });
});

describe('findMatches', () => {
  it('finds performance and harm terms', () => {
    expect(kinds('The cartridge leaked and the patient was admitted with DKA.')).toEqual(
      expect.arrayContaining(['performance', 'harm']),
    );
  });
  it('records source and offsets', () => {
    const [m] = findMatches([{ source: 'comment:2', text: 'it leaked' }]);
    expect(m).toMatchObject({ source: 'comment:2', start: 3, end: 9, text: 'leaked' });
  });
});

describe('negation', () => {
  it.each([
    ['No leaks or alarms so far.', 'leak'],
    ['There was no sign of a leak.', 'leak'],
    ['I did not notice any leaking.', 'leaking'],
    ['We havent seen any cracks.', 'cracks'],
  ])('negates "%s"', (text, term) => {
    expect(isNegated(text, text.indexOf(term))).toBe(true);
  });

  it.each([
    ["The pump didn't alarm when the cartridge leaked.", 'leaked'],
    ['No problem with billing, but the pump leaked.', 'leaked'],
    ['No leaks and the alarm failed to sound.', 'alarm'],
  ])('does not negate across a scope boundary in "%s"', (text, term) => {
    expect(isNegated(text, text.indexOf(term))).toBe(false);
  });
});
