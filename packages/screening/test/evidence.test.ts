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

describe('verifyEvidence against the source text', () => {
  const plain = normalizeSegments([
    { source: 'comment:4', text: 'The cartridge\nleaked twice this week.' },
  ]);

  it('matches a space in the quote against a line break and returns the source text', () => {
    const out = verifyEvidence(
      [{ quote: 'The cartridge leaked twice', source: 'comment:4' }],
      plain,
    );
    expect(out).toEqual([{ quote: 'The cartridge\nleaked twice', source: 'comment:4' }]);
  });

  it('accepts letter-case differences and returns the source casing', () => {
    const out = verifyEvidence(
      [{ quote: 'THE CARTRIDGE LEAKED TWICE', source: 'comment:4' }],
      plain,
    );
    expect(out[0]?.quote).toBe('The cartridge\nleaked twice');
  });

  it('still rejects a fabricated quote that shares some words', () => {
    expect(
      verifyEvidence([{ quote: 'the cartridge exploded twice', source: 'comment:4' }], plain),
    ).toEqual([]);
  });

  it('matches punctuation in a quote literally', () => {
    const withParens = normalizeSegments([
      { source: 'comment:5', text: 'The pump (model A+) leaked.' },
    ]);
    const out = verifyEvidence(
      [{ quote: 'the pump (model A+) leaked', source: 'comment:5' }],
      withParens,
    );
    expect(out[0]?.quote).toBe('The pump (model A+) leaked');
  });

  it('maps sanitized angle brackets back to the source text', () => {
    const tagged = normalizeSegments([{ source: 'comment:6', text: 'Saw <b>bold</b> leak.' }]);
    const out = verifyEvidence([{ quote: 'Saw ‹b›bold‹/b› leak', source: 'comment:6' }], tagged);
    expect(out[0]?.quote).toBe('Saw <b>bold</b> leak');
  });

  it('clips source, author and at to the contract limits', () => {
    const long = normalizeSegments([
      {
        source: 's'.repeat(100),
        author: 'A'.repeat(200),
        at: 'T'.repeat(60),
        text: 'The cartridge leaked twice this week.',
      },
    ]);
    const out = verifyEvidence([{ quote: 'The cartridge leaked', source: 'x' }], long);
    expect(out[0]?.source).toHaveLength(64);
    expect(out[0]?.author).toHaveLength(128);
    expect(out[0]?.at).toHaveLength(40);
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

describe('evidence from raw, un-normalized segments', () => {
  const raw = [
    {
      source: 'description',
      text: 'thanks for the quick reply  yesterday.\r\nThe cartridge leaked again.',
    },
  ];

  it('evidenceFromMatches quotes the sentence the rules matched', () => {
    const out = evidenceFromMatches(screenRules(raw).matches, raw);
    expect(out).toEqual([{ quote: 'The cartridge leaked again.', source: 'description' }]);
  });

  it('evidenceFromMatches quotes the right sentence when spacing shifts offsets past a sentence end', () => {
    const shifted = [
      {
        source: 'description',
        text: `thanks for the quick reply${' '.repeat(40)}yesterday.\r\nIt leaked again.`,
      },
    ];
    const out = evidenceFromMatches(screenRules(shifted).matches, shifted);
    expect(out).toEqual([{ quote: 'It leaked again.', source: 'description' }]);
  });

  it('verifyEvidence returns the quote from the normalized text', () => {
    const out = verifyEvidence(
      [{ quote: 'yesterday. The cartridge leaked', source: 'description' }],
      raw,
    );
    expect(out).toEqual([{ quote: 'yesterday.\nThe cartridge leaked', source: 'description' }]);
  });
});
