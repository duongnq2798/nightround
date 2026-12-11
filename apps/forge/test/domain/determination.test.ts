import { DeterminationInputSchema } from '@nightround/contract';
import { determinationHash } from '@nightround/contract/hash';
import { RULES_VERSION } from '@nightround/screening';
import { describe, expect, it } from 'vitest';
import { FAST_PATH_RATIONALE, REVIEWER_REQUIRED } from '../../src/domain/copy';
import {
  authorizationError,
  buildRecord,
  checkMirror,
  daysSince,
  fastPathEligible,
  fastPathInput,
  isTriageCurrent,
  needsReopen,
  parseDeterminationProperty,
  toProperty,
  toView,
} from '../../src/domain/determination';
import { fromRow, toRow } from '../../src/domain/determination-row';
import { record, triageProperty } from '../factories';

const hash = 'a'.repeat(64);

describe('isTriageCurrent', () => {
  it('needs the same content hash and rules version', () => {
    expect(isTriageCurrent(triageProperty(), hash)).toBe(true);
    expect(isTriageCurrent(triageProperty(), 'c'.repeat(64))).toBe(false);
    expect(isTriageCurrent(triageProperty({ rulesVersion: '1.0.0' }), hash)).toBe(false);
    expect(isTriageCurrent(triageProperty({ contentHash: undefined }), hash)).toBe(false);
    expect(isTriageCurrent(null, hash)).toBe(false);
    expect(RULES_VERSION).toBe('1.1.0');
  });
});

describe('fastPathEligible (spec §6.1)', () => {
  const base = { triage: triageProperty(), current: true, hasRecord: false, hasProperty: false };
  it('allows an unlikely, harmless, current triage, hybrid or rules only', () => {
    expect(fastPathEligible(base)).toEqual({ eligible: true, reason: '' });
    const rulesOnly = { ...base, triage: triageProperty({ mode: 'rules-only', model: null }) };
    expect(fastPathEligible(rulesOnly).eligible).toBe(true);
  });
  it('refuses with a reason in every other case', () => {
    expect(fastPathEligible({ ...base, hasRecord: true, hasProperty: true })).toEqual({
      eligible: false,
      reason: 'A determination exists. A reviewer can revise it.',
    });
    expect(fastPathEligible({ ...base, triage: null }).reason).toMatch(/triage/i);
    expect(fastPathEligible({ ...base, current: false }).reason).toMatch(/out of date/);
    expect(
      fastPathEligible({ ...base, triage: triageProperty({ verdict: 'possible' }) }).eligible,
    ).toBe(false);
    expect(
      fastPathEligible({ ...base, triage: triageProperty({ harmSignal: true }) }).reason,
    ).toMatch(/harm/);
  });
  // Task 12 Step 9: under the mismatch notice the panel said "A determination exists".
  it('does not call a property with no record behind it a determination (ruling R4)', () => {
    expect(fastPathEligible({ ...base, hasProperty: true })).toEqual({
      eligible: false,
      reason: 'The stored determination is not one Nightround made. A reviewer must decide.',
    });
  });
});

describe('fastPathInput', () => {
  it('is a valid NOT_COMPLAINT input with day 0 on the creation date', () => {
    const input = fastPathInput('NRT-1', '2026-11-30T09:15:00.000+0700', undefined);
    expect(DeterminationInputSchema.parse(input)).toEqual(input);
    expect(input).toMatchObject({
      outcome: 'NOT_COMPLAINT',
      path: 'fast',
      categories: [],
      ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'NO' },
      dayZero: '2026-11-30',
      dayZeroSource: 'Ticket created',
      rationale: FAST_PATH_RATIONALE,
    });
  });
  it("keeps the agent's edited rationale", () => {
    expect(fastPathInput('NRT-1', '2026-11-30', '  Asked for a manual. ').rationale).toBe(
      'Asked for a manual.',
    );
  });
});

describe('buildRecord and toProperty', () => {
  const meta = {
    id: 'rec-9',
    decidedBy: 'acc-reviewer',
    decidedAt: '2026-11-30T04:00:00.000Z',
    triageMode: 'rules-only' as const,
    supersedesId: 'rec-1',
  };
  it('builds the record with the reportability flag and the triage mode', () => {
    const built = buildRecord(
      {
        issueKey: 'NRT-1',
        outcome: 'COMPLAINT',
        path: 'reviewer',
        allegationQuote: ' it leaked ',
        categories: ['performance'],
        ae: { death: 'NO', seriousInjury: 'UNKNOWN', malfunction: 'NO' },
        dayZero: '2026-11-14',
        dayZeroSource: 'Mentioned in comment 10023',
      },
      meta,
    );
    expect(built).toMatchObject({
      id: 'rec-9',
      allegationQuote: 'it leaked',
      rationale: null,
      reportabilityFlag: true,
      triageMode: 'rules-only',
      supersedesId: 'rec-1',
    });
  });
  it('mirrors the record in the property, with the hash of the record', () => {
    const property = toProperty(record());
    expect(property).toEqual({
      schemaVersion: 1,
      outcome: 'COMPLAINT',
      path: 'reviewer',
      decidedBy: 'acc-reviewer',
      decidedAt: '2026-11-30T04:00:00.000Z',
      recordId: 'rec-1',
      hash: determinationHash(record()),
    });
    expect(parseDeterminationProperty(property)).toEqual(property);
    expect(parseDeterminationProperty({ outcome: 'COMPLAINT' })).toBeNull();
  });
});

describe('checkMirror (ruling R4)', () => {
  const stored = record();
  const property = toProperty(stored);
  it('is ok when the property mirrors the record of this issue', () => {
    expect(checkMirror('NRT-1', property, stored)).toBe('ok');
  });
  it('reports none, no-property, no-record and invalid', () => {
    expect(checkMirror('NRT-1', null, null)).toBe('none');
    expect(checkMirror('NRT-1', undefined, stored)).toBe('no-property');
    expect(checkMirror('NRT-1', property, null)).toBe('no-record');
    expect(checkMirror('NRT-1', { ...property, outcome: 'MAYBE' }, stored)).toBe('invalid');
  });
  it('reports a forged property: well-formed, with a hash no record has', () => {
    const forged = { ...property, hash: 'f'.repeat(64) };
    expect(checkMirror('NRT-1', forged, stored)).toBe('mismatch');
  });
  it('reports a property copied from another issue', () => {
    const foreign = record({ issueKey: 'NRT-2' });
    expect(checkMirror('NRT-1', toProperty(foreign), foreign)).toBe('mismatch');
  });
  it('reports a hand-edited outcome', () => {
    expect(checkMirror('NRT-1', { ...property, outcome: 'NOT_COMPLAINT' }, stored)).toBe(
      'mismatch',
    );
  });
  it('accepts a record whose recorder was erased, when the rest of the property matches', () => {
    const erased = { ...stored, decidedBy: 'erased-account' };
    const storedHash = determinationHash(stored);
    expect(checkMirror('NRT-1', property, erased, storedHash)).toBe('ok');
    expect(
      checkMirror('NRT-1', { ...property, outcome: 'NOT_COMPLAINT' }, erased, storedHash),
    ).toBe('mismatch');
    expect(checkMirror('NRT-1', { ...property, hash: 'f'.repeat(64) }, erased, storedHash)).toBe(
      'mismatch',
    );
    expect(checkMirror('NRT-1', property, { ...erased, rationale: 'Edited.' }, storedHash)).toBe(
      'mismatch',
    );
  });
  it('M2: an erased record pins the original recorder through the stored hash', () => {
    const erased = { ...stored, decidedBy: 'erased-account' };
    // Someone who knows the record's fields forges a property naming another person.
    const other = { ...stored, decidedBy: 'acc-someone-else' };
    const forged = { ...property, decidedBy: other.decidedBy, hash: determinationHash(other) };
    expect(checkMirror('NRT-1', forged, erased, determinationHash(stored))).toBe('mismatch');
    expect(checkMirror('NRT-1', property, erased)).toBe('mismatch');
  });
  it('accepts a property whose recorder was erased while the record still names them', () => {
    const erasedProperty = { ...property, decidedBy: 'erased-account' };
    expect(checkMirror('NRT-1', erasedProperty, stored)).toBe('ok');
    expect(checkMirror('NRT-1', erasedProperty, { ...stored, rationale: 'Edited.' })).toBe(
      'mismatch',
    );
  });
  it('checks a property and a record both erased against the hash stored with the record', () => {
    const erased = { ...stored, decidedBy: 'erased-account' };
    const erasedProperty = { ...property, decidedBy: 'erased-account' };
    const storedHash = determinationHash(stored);
    expect(checkMirror('NRT-1', erasedProperty, erased, storedHash)).toBe('ok');
    expect(checkMirror('NRT-1', erasedProperty, erased, 'f'.repeat(64))).toBe('mismatch');
    expect(checkMirror('NRT-1', erasedProperty, erased)).toBe('mismatch');
    expect(
      checkMirror('NRT-1', { ...erasedProperty, outcome: 'NOT_COMPLAINT' }, erased, storedHash),
    ).toBe('mismatch');
  });
  it('reopens on every state except ok and no-property', () => {
    expect(['none', 'no-record', 'mismatch', 'invalid'].every((s) => needsReopen(s as never))).toBe(
      true,
    );
    expect(needsReopen('ok')).toBe(false);
    expect(needsReopen('no-property')).toBe(false);
  });
});

describe('the SQL row (ruling R6)', () => {
  it('round-trips the record so the hash still matches', () => {
    const stored = record({ rationale: 'Because.', supersedesId: 'rec-0' });
    const row = toRow(stored, determinationHash(stored));
    expect(row.categories).toBe('["performance"]');
    expect(row.reportability_flag).toBe(1);
    const back = fromRow({ ...row, reportability_flag: '1' });
    expect(back).toEqual(stored);
    expect(determinationHash(back)).toBe(determinationHash(stored));
  });
  it('reads a false flag in any of the forms the driver returns', () => {
    const row = toRow(record({ reportabilityFlag: false }), 'x');
    for (const value of [0, '0', false]) {
      expect(fromRow({ ...row, reportability_flag: value }).reportabilityFlag).toBe(false);
    }
  });
});

describe('daysSince, toView and authorizationError', () => {
  it('counts whole days, never below zero', () => {
    expect(daysSince('2026-11-14', '2026-11-30')).toBe(16);
    expect(daysSince('2026-12-02', '2026-11-30')).toBe(0);
  });
  it('builds the view the panel shows', () => {
    expect(toView(record(), 'Riley Reviewer')).toMatchObject({
      recordId: 'rec-1',
      decidedByName: 'Riley Reviewer',
      reportabilityFlag: true,
    });
  });
  it('lets only reviewers use the full form and anyone use an eligible fast path', () => {
    const reviewerInput = { path: 'reviewer' as const };
    const fastInput = { path: 'fast' as const };
    const open = { eligible: true, reason: '' };
    const closed = { eligible: false, reason: 'Waiting for triage.' };
    expect(authorizationError(reviewerInput, { isReviewer: false, fastPath: open })).toBe(
      REVIEWER_REQUIRED,
    );
    expect(authorizationError(reviewerInput, { isReviewer: true, fastPath: closed })).toBeNull();
    expect(authorizationError(fastInput, { isReviewer: false, fastPath: open })).toBeNull();
    expect(authorizationError(fastInput, { isReviewer: true, fastPath: closed })).toBe(
      'Waiting for triage.',
    );
  });
});
