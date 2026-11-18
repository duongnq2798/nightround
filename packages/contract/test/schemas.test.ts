import {
  DeterminationInputSchema,
  needsReportabilityAssessment,
  TriagePropertySchema,
} from '@nightround/contract';
import { canonicalJson, hashRecord } from '@nightround/contract/hash';
import { describe, expect, it } from 'vitest';

const triage = {
  schemaVersion: 1,
  verdict: 'likely',
  score: 65,
  harmSignal: true,
  howTo: true,
  categories: ['performance'],
  evidence: [{ quote: 'the cartridge leaked', source: 'comment:2' }],
  ae: { death: 'NO', seriousInjury: 'UNKNOWN', malfunction: 'YES' },
  udis: [{ issuer: 'GS1', di: '09520000123451', lot: '2406A', valid: true }],
  lots: ['2406A'],
  rulesVersion: '1.0.0',
  model: 'claude-haiku-4-5-20251001',
  mode: 'hybrid',
  at: '2026-11-18T10:00:00.000Z',
};

const determination = {
  issueKey: 'CORV-12',
  outcome: 'COMPLAINT',
  path: 'reviewer',
  allegationQuote: 'the cartridge leaked',
  categories: ['performance'],
  ae: { death: 'NO', seriousInjury: 'UNKNOWN', malfunction: 'YES' },
  dayZero: '2026-11-14',
  dayZeroSource: 'Distributor email, Saturday 14 Nov',
};

describe('TriagePropertySchema', () => {
  it('accepts a valid property', () => {
    expect(TriagePropertySchema.safeParse(triage).success).toBe(true);
  });
  it('rejects quotes longer than 300 characters', () => {
    const long = { ...triage, evidence: [{ quote: 'x'.repeat(301), source: 'description' }] };
    expect(TriagePropertySchema.safeParse(long).success).toBe(false);
  });
  it('rejects more than three quotes', () => {
    const many = { ...triage, evidence: Array(4).fill(triage.evidence[0]) };
    expect(TriagePropertySchema.safeParse(many).success).toBe(false);
  });
});

describe('DeterminationInputSchema', () => {
  it('accepts a complete complaint determination', () => {
    expect(DeterminationInputSchema.safeParse(determination).success).toBe(true);
  });
  it('requires a rationale for "not a complaint"', () => {
    const result = DeterminationInputSchema.safeParse({
      ...determination,
      outcome: 'NOT_COMPLAINT',
      allegationQuote: undefined,
      categories: [],
    });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain('rationale');
  });
  it('requires a quote and a category for a complaint', () => {
    const result = DeterminationInputSchema.safeParse({
      ...determination,
      allegationQuote: ' ',
      categories: [],
    });
    expect(result.error?.issues.map((i) => i.path.join('.'))).toEqual(
      expect.arrayContaining(['allegationQuote', 'categories']),
    );
  });
  it('only allows "not a complaint" on the fast path', () => {
    expect(DeterminationInputSchema.safeParse({ ...determination, path: 'fast' }).success).toBe(
      false,
    );
  });
  it('rejects malformed issue keys', () => {
    expect(
      DeterminationInputSchema.safeParse({ ...determination, issueKey: 'corv 12' }).success,
    ).toBe(false);
  });
});

describe('needsReportabilityAssessment', () => {
  it('is false for non-complaints', () => {
    expect(
      needsReportabilityAssessment({
        outcome: 'NOT_COMPLAINT',
        ae: { death: 'YES', seriousInjury: 'NO', malfunction: 'NO' },
      }),
    ).toBe(false);
  });
  it('is true when any adverse event fact is YES or UNKNOWN', () => {
    expect(
      needsReportabilityAssessment({
        outcome: 'COMPLAINT',
        ae: { death: 'NO', seriousInjury: 'UNKNOWN', malfunction: 'NO' },
      }),
    ).toBe(true);
  });
  it('is false when every fact is NO', () => {
    expect(
      needsReportabilityAssessment({
        outcome: 'COMPLAINT',
        ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'NO' },
      }),
    ).toBe(false);
  });
});

describe('hashing', () => {
  it('produces key-order independent canonical JSON', () => {
    expect(canonicalJson({ b: [2, 3], a: 1, c: undefined })).toBe('{"a":1,"b":[2,3]}');
  });
  it('hashes canonical JSON with sha256', () => {
    expect(hashRecord({ b: [2, 3], a: 1 })).toBe(
      'efbd0040190fb0871831e606c581f8a66db79d8e2bb836745a70051306956070',
    );
  });
});

describe('canonicalJson follows JSON.stringify and never collides silently', () => {
  it('sorts object keys at every depth', () => {
    expect(canonicalJson({ z: { b: 1, a: { d: 2, c: 3 } }, a: [{ y: 1, x: 2 }] })).toBe(
      '{"a":[{"x":2,"y":1}],"z":{"a":{"c":3,"d":2},"b":1}}',
    );
  });
  it('writes undefined inside an array as null', () => {
    expect(canonicalJson([1, undefined, 2])).toBe('[1,null,2]');
  });
  it('writes array holes as null, as JSON.stringify does', () => {
    const holey = new Array<number>(3);
    holey[0] = 1;
    holey[2] = 2;
    expect(canonicalJson(holey)).toBe('[1,null,2]');
    expect(canonicalJson(holey)).toBe(JSON.stringify(holey));
    expect(canonicalJson(new Array(1))).toBe('[null]');
    expect(canonicalJson(new Array(3))).toBe('[null,null,null]');
  });
  it('does not let a sparse array collide with an empty array', () => {
    expect(hashRecord(new Array(1))).not.toBe(hashRecord([]));
  });
  it('omits functions and symbols from objects and writes them as null in arrays', () => {
    expect(canonicalJson({ a: () => 1, b: Symbol('x'), c: [() => 1, Symbol('y')] })).toBe(
      '{"c":[null,null]}',
    );
  });
  it('serializes a Date as its JSON-quoted ISO string', () => {
    expect(canonicalJson(new Date('2026-11-18T10:00:00.000Z'))).toBe('"2026-11-18T10:00:00.000Z"');
  });
  it('hashes records that differ only in a Date field differently', () => {
    const earlier = { at: new Date('2026-11-18T10:00:00.000Z') };
    const later = { at: new Date('2026-11-18T10:00:01.000Z') };
    expect(hashRecord(earlier)).not.toBe(hashRecord(later));
  });
  it('throws TypeError for a top-level undefined, function or symbol', () => {
    expect(() => canonicalJson(undefined)).toThrow(TypeError);
    expect(() => canonicalJson(() => 1)).toThrow(TypeError);
    expect(() => canonicalJson(Symbol('x'))).toThrow(TypeError);
  });
  it('throws TypeError for NaN, Infinity and bigint, at any depth', () => {
    expect(() => canonicalJson(Number.NaN)).toThrow(TypeError);
    expect(() => canonicalJson({ a: [Number.POSITIVE_INFINITY] })).toThrow(TypeError);
    expect(() => canonicalJson(1n)).toThrow(TypeError);
    expect(() => canonicalJson({ a: { b: 1n } })).toThrow(TypeError);
  });
});
