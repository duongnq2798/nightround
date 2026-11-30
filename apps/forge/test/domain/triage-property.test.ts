import { TriagePropertySchema } from '@nightround/contract';
import { hashRecord } from '@nightround/contract/hash';
import { triage } from '@nightround/screening';
import { describe, expect, it } from 'vitest';
import { contentHash, fullText, issueSegments } from '../../src/domain/content';
import { contractIdentifiers } from '../../src/domain/identifiers';
import {
  buildTriageProperty,
  parseTriageProperty,
  TriagePropertyWriteSchema,
  trustedTriage,
} from '../../src/domain/triage-property';
import { snapshot, triageProperty, triageResult } from '../factories';

const at = '2026-11-30T03:00:00.000Z';
const hash = 'b'.repeat(64);
const noIds = { udis: [], lots: [] };

describe('buildTriageProperty', () => {
  it('writes a property that passes the contract in strict mode', () => {
    const property = buildTriageProperty(triageResult(), noIds, hash, at);
    expect(TriagePropertyWriteSchema.parse(property)).toEqual(property);
    expect(property).toMatchObject({ contentHash: hash, mode: 'hybrid', at });
  });
  it('keeps three evidence items, drops the author and clips the rationale', () => {
    const evidence = [1, 2, 3, 4].map((n) => ({
      quote: `quote ${n}`,
      source: 'description',
      author: 'Dana Smith',
    }));
    const property = buildTriageProperty(
      triageResult({ evidence, rationale: 'r'.repeat(500) }),
      noIds,
      hash,
      at,
    );
    expect(property.evidence).toHaveLength(3);
    expect(property.evidence.some((e) => 'author' in e)).toBe(false);
    expect(property.rationale).toHaveLength(400);
  });
  it('clips a quote over 300 characters', () => {
    const long = [{ quote: 'q'.repeat(320), source: 'description' }];
    const property = buildTriageProperty(triageResult({ evidence: long }), noIds, hash, at);
    expect(property.evidence[0]?.quote).toHaveLength(300);
  });
});

describe('the property writer and the real pipeline (seam test)', () => {
  it('turns oversized ticket text into a valid property', async () => {
    const udis = [0, 2, 3, 4, 5, 6].map((d) => `(01)0952000012345${d}`).join(' ');
    const issue = snapshot({
      summary: 'Pump failed, glucose went up to 320, she went to the ER',
      description: `Device label ${udis} (01)09520000123451(17)271231(10)2406A. Lot 2406A.`,
      comments: Array.from({ length: 30 }, (_, i) => ({
        id: String(10000 + i),
        text: `Comment ${i}: the alarm failed again and the pump stopped.`,
        created: '2026-11-30T10:00:00.000+0700',
        nightround: false,
      })),
    });
    const segments = issueSegments(issue);
    const result = await triage(segments);
    const ids = contractIdentifiers(fullText(segments), 2026);
    const property = buildTriageProperty(result, ids, contentHash(segments), at);
    expect(TriagePropertyWriteSchema.safeParse(property).success).toBe(true);
    expect(property.udis.length).toBeLessThanOrEqual(5);
    expect(property.evidence.length).toBeLessThanOrEqual(3);
    expect(property.mode).toBe('rules-only');
    expect(JSON.parse(JSON.stringify(property))).toEqual(property);
  });
});

describe('TriagePropertyWriteSchema and parseTriageProperty', () => {
  it('rejects an unknown key at the top level', () => {
    expect(TriagePropertyWriteSchema.safeParse({ ...triageProperty(), extra: 1 }).success).toBe(
      false,
    );
  });
  it('parses a stored property and returns null for anything else', () => {
    expect(parseTriageProperty(triageProperty())).toEqual(
      TriagePropertySchema.parse(triageProperty()),
    );
    expect(parseTriageProperty({ verdict: 'unlikely' })).toBeNull();
    expect(parseTriageProperty(null)).toBeNull();
  });
});

// Final review I2: anyone who can edit a request can write its triage property.
describe('trustedTriage', () => {
  it('trusts a triage property only when its hash is the one Nightround stored', () => {
    const written = triageProperty();
    expect(trustedTriage(written, hashRecord(written))).toEqual(written);
    expect(trustedTriage(written, null)).toBeNull();
    const forged = { ...written, verdict: 'unlikely', harmSignal: false, score: 0, howTo: true };
    const tampered = { ...written, harmSignal: !written.harmSignal };
    expect(trustedTriage(tampered, hashRecord(written))).toBeNull();
    expect(trustedTriage(forged, hashRecord(forged))).toEqual(forged);
    expect(trustedTriage(null, hashRecord(written))).toBeNull();
  });
});
