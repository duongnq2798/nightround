import { findMatches, isNegated, LEXICON, normalizeSegments } from '@nightround/screening';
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

describe('does not negate complaint phrasings', () => {
  it.each([
    ["I can't believe the pump leaked again.", 'p.leak'],
    ['I have no idea why the cartridge leaked.', 'p.leak'],
    ["I don't know why it leaks.", 'p.leak'],
    ['Not sure why, the pump leaked.', 'p.leak'],
    ['We did not expect the cartridge to crack.', 'q.crack'],
    ['The cartridge never stops leaking.', 'p.leak'],
    ["The pump won't stop leaking.", 'p.leak'],
    ["It doesn't stop leaking.", 'p.leak'],
    ['Customer states pump did not stop leaking', 'p.leak'],
    ['No issues with the pump, sensor failed.', 'p.component-failed'],
    ['Without warning, the pump stopped working.', 'r.stopped'],
    ['Unit no 7 cracked on day two.', 'q.crack'],
    ['Not only did the pump leak, the patient was hospitalized.', 'p.leak'],
    ['Patient did not wake, paramedics were called.', 'h.hospital'],
    ['No alarm, ER visit that night.', 'h.er'],
  ])('keeps "%s" un-negated as %s', (text, entryId) => {
    const matches = findMatches(normalizeSegments([{ source: 'description', text }]));
    expect(matches).toContainEqual(expect.objectContaining({ entryId, negated: false }));
  });
});

describe('offsets', () => {
  it('index the normalized text that findMatches receives', () => {
    const segments = normalizeSegments([
      { source: 'description', text: '\r\n  The \u201Cpump\u201D \uFB01rst leaked again' },
    ]);
    const matches = findMatches(segments);
    expect(matches.map((m) => m.text)).toContain('leaked');
    for (const m of matches) {
      expect(segments[0]?.text.slice(m.start, m.end)).toBe(m.text);
    }
  });
});

describe('shared pattern state', () => {
  it('ignores lastIndex left on an exported pattern', () => {
    const entry = LEXICON.find((e) => e.id === 'p.leak');
    if (!entry) throw new Error('p.leak is missing from LEXICON');
    try {
      expect(entry.pattern.test('leak')).toBe(true);
      const matches = findMatches([{ source: 'description', text: 'leak leak' }]).filter(
        (m) => m.entryId === 'p.leak',
      );
      expect(matches).toHaveLength(2);
    } finally {
      entry.pattern.lastIndex = 0;
    }
  });
});

describe('p.alarm-failed recall', () => {
  it.each([
    'The alarm never went off.',
    'The alarm never sounded.',
    'The alarm never triggered.',
    'The alert never activated.',
    'The alarm never worked.',
    'The alarm never beeped.',
  ])('flags "%s"', (text) => {
    const matches = findMatches(normalizeSegments([{ source: 'description', text }]));
    expect(matches).toContainEqual(
      expect.objectContaining({ entryId: 'p.alarm-failed', negated: false }),
    );
  });
});
