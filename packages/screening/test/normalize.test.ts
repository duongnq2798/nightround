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
