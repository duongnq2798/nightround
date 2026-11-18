import { normalizeSegments, normalizeText, truncateForLlm } from '@nightround/screening';
import { describe, expect, it } from 'vitest';

describe('normalizeText', () => {
  it('straightens quotes, removes non-breaking spaces and CRLF', () => {
    expect(normalizeText('It’s “leaking” again\r\n\r\n\r\nok')).toBe('It\'s "leaking" again\n\nok');
  });
});

describe('normalizeSegments', () => {
  it('drops empty segments', () => {
    expect(
      normalizeSegments([
        { source: 'summary', text: '  ' },
        { source: 'description', text: 'x' },
      ]),
    ).toEqual([{ source: 'description', text: 'x' }]);
  });
});

describe('truncateForLlm', () => {
  it('keeps segment order and cuts at the character budget', () => {
    const segments = [
      { source: 'description', text: 'a'.repeat(50) },
      { source: 'comment:1', text: 'b'.repeat(50) },
    ];
    const cut = truncateForLlm(segments, 70);
    expect(cut.map((s) => s.text.length)).toEqual([50, 20]);
  });
});

describe('normalizeText character handling', () => {
  it('maps acute accents and modifier apostrophes to straight apostrophes', () => {
    expect(normalizeText('don\u00B4t')).toBe("don't");
    expect(normalizeText('don\u02BCt')).toBe("don't");
  });

  it('deletes zero-width characters and soft hyphens', () => {
    expect(normalizeText('mis\u200Blabeled pump')).toBe('mislabeled pump');
    expect(normalizeText('a\u00ADb\u200Cc\u200Dd\u2060e\uFEFF f')).toBe('abcde f');
  });

  it('maps no-break and other Unicode spaces to plain spaces', () => {
    expect(normalizeText('a\u00A0b\u2000c\u200Ad\u202Fe\u205Ff\u3000g')).toBe('a b c d e f g');
  });
});

describe('truncateForLlm surrogates', () => {
  it('does not leave a lone high surrogate at the cut', () => {
    const [cut] = truncateForLlm([
      { source: 'description', text: `${'x'.repeat(5999)}\u{1F600}tail` },
    ]);
    expect(cut?.text.length).toBe(5999);
    expect(cut?.text).toBe('x'.repeat(5999));
  });
});
