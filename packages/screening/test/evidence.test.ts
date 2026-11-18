import {
  evidenceFromMatches,
  normalizeSegments,
  screenRules,
  verifyEvidence,
} from '@nightround/screening';
import { describe, expect, it } from 'vitest';

const segments = normalizeSegments([
  { source: 'description', text: 'Customer needs cartridges.' },
  {
    source: 'comment:2',
    author: 'Distributor',
    text: 'Per the clinic, the cartridge leaked and the patient was admitted with “DKA”.',
  },
]);

describe('verifyEvidence', () => {
  it('keeps exact quotes and fixes a wrong source', () => {
    const out = verifyEvidence(
      [{ quote: 'the cartridge leaked and the patient', source: 'description' }],
      segments,
    );
    expect(out).toEqual([
      { quote: 'the cartridge leaked and the patient', source: 'comment:2', author: 'Distributor' },
    ]);
  });
  it('matches quotes copied with curly quotes and odd spaces', () => {
    const out = verifyEvidence([{ quote: 'admitted with “DKA”', source: 'comment:2' }], segments);
    expect(out[0]?.quote).toBe('admitted with "DKA"');
  });
  it('drops invented quotes', () => {
    expect(
      verifyEvidence([{ quote: 'the pump exploded loudly', source: 'comment:2' }], segments),
    ).toEqual([]);
  });
  it('keeps at most three quotes', () => {
    const q = (quote: string) => ({ quote, source: 'comment:2' });
    const out = verifyEvidence(
      [
        q('Per the clinic'),
        q('the cartridge leaked'),
        q('the patient was admitted'),
        q('admitted with "DKA"'),
      ],
      segments,
    );
    expect(out).toHaveLength(3);
  });
});

describe('evidenceFromMatches', () => {
  it('returns the sentence around each match, harm first', () => {
    const rules = screenRules(segments);
    const out = evidenceFromMatches(rules.matches, segments);
    expect(out[0]?.source).toBe('comment:2');
    expect(out[0]?.quote).toContain('DKA');
    expect(out.every((e) => e.quote.length <= 300)).toBe(true);
  });
});
