import {
  type DeterminationInput,
  type DeterminationProperty,
  DeterminationPropertySchema,
  type DeterminationRecord,
  DeterminationRecordSchema,
  needsReportabilityAssessment,
  SCHEMA_VERSION,
  type TriageProperty,
} from '@nightround/contract';
import { determinationHash } from '@nightround/contract/hash';
import { RULES_VERSION } from '@nightround/screening';
import { z } from 'zod';
import type { DeterminationView, MirrorState } from '../api-types';
import { FAST_PATH_RATIONALE, REVIEWER_REQUIRED } from './copy';
import { ERASED_ACCOUNT } from './personal-data';

/** Spec §5.1 step 4: the stored triage was made on this text, with these rules. */
export function isTriageCurrent(
  triage: TriageProperty | null,
  contentHash: string,
  rulesVersion: string = RULES_VERSION,
): boolean {
  return (
    triage !== null && triage.contentHash === contentHash && triage.rulesVersion === rulesVersion
  );
}

/** Spec §6.1 and ruling R12. A rules-only triage keeps the fast path open, so agents are not blocked. */
export function fastPathEligible(input: {
  triage: TriageProperty | null;
  current: boolean;
  /** A record of this issue exists. */
  hasRecord: boolean;
  /** The determination property is on the issue. */
  hasProperty: boolean;
}): { eligible: boolean; reason: string } {
  const no = (reason: string) => ({ eligible: false, reason });
  if (input.hasRecord) return no('A determination exists. A reviewer can revise it.');
  // Ruling R4: a property no record backs is not a determination (the panel shows a mismatch).
  if (input.hasProperty) {
    return no('The stored determination is not one Nightround made. A reviewer must decide.');
  }
  if (!input.triage) return no('Waiting for triage.');
  if (!input.current) return no('The triage is out of date. A new triage has been queued.');
  if (input.triage.harmSignal) return no('Triage found a harm signal. A reviewer must decide.');
  if (input.triage.verdict !== 'unlikely') {
    return no('Triage suggests a possible complaint. A reviewer must decide.');
  }
  return { eligible: true, reason: '' };
}

/** The fast path records NOT_COMPLAINT, no categories, all adverse-event facts NO (ruling R12). */
export function fastPathInput(
  issueKey: string,
  created: string,
  rationale: string | undefined,
): DeterminationInput {
  return {
    issueKey,
    outcome: 'NOT_COMPLAINT',
    path: 'fast',
    categories: [],
    ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'NO' },
    dayZero: created.slice(0, 10),
    dayZeroSource: 'Ticket created',
    rationale: rationale?.trim() || FAST_PATH_RATIONALE,
  };
}

export function buildRecord(
  input: DeterminationInput,
  meta: {
    id: string;
    decidedBy: string;
    decidedAt: string;
    triageMode: 'hybrid' | 'rules-only';
    supersedesId: string | null;
  },
): DeterminationRecord {
  return DeterminationRecordSchema.parse({
    id: meta.id,
    issueKey: input.issueKey,
    outcome: input.outcome,
    allegationQuote: input.allegationQuote?.trim() || null,
    categories: input.categories,
    ae: input.ae,
    dayZero: input.dayZero,
    dayZeroSource: input.dayZeroSource,
    rationale: input.rationale?.trim() || null,
    reportabilityFlag: needsReportabilityAssessment(input),
    path: input.path,
    triageMode: meta.triageMode,
    decidedBy: meta.decidedBy,
    decidedAt: meta.decidedAt,
    supersedesId: meta.supersedesId,
  });
}

const DeterminationPropertyWriteSchema = z.strictObject(DeterminationPropertySchema.shape);

export function toProperty(record: DeterminationRecord): DeterminationProperty {
  return DeterminationPropertyWriteSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    outcome: record.outcome,
    path: record.path,
    decidedBy: record.decidedBy,
    decidedAt: record.decidedAt,
    recordId: record.id,
    hash: determinationHash(record),
  });
}

export function parseDeterminationProperty(value: unknown): DeterminationProperty | null {
  const parsed = DeterminationPropertySchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Ruling R4: the property must mirror a record of this issue. A forged property (well-formed but
 * with no matching record) or one copied from another issue is a mismatch.
 *
 * A closed account is erased from both copies (spec 2026-12-11), and neither hash is recomputed:
 * the property keeps the hash of the record as it was written. When only the property is erased,
 * the record completes it and the hash proves every other field. Whenever the record is erased,
 * `storedHash` (the hash column written with the record) is required: it pins the original
 * recorder, so a property cannot attribute the decision to someone else. Without it the property
 * is a mismatch.
 */
export function checkMirror(
  issueKey: string,
  property: unknown,
  record: DeterminationRecord | null,
  storedHash?: string | null,
): MirrorState {
  if (property === null || property === undefined) return record ? 'no-property' : 'none';
  const parsed = parseDeterminationProperty(property);
  if (!parsed) return 'invalid';
  if (!record) return 'no-record';
  const recordErased = record.decidedBy === ERASED_ACCOUNT;
  const propertyErased = parsed.decidedBy === ERASED_ACCOUNT;
  const fieldsMatch =
    record.issueKey === issueKey &&
    parsed.recordId === record.id &&
    parsed.outcome === record.outcome &&
    parsed.path === record.path &&
    parsed.decidedAt === record.decidedAt;
  let hashMatches: boolean;
  if (recordErased && propertyErased) {
    hashMatches = typeof storedHash === 'string' && parsed.hash === storedHash;
  } else if (recordErased) {
    // The stored hash pins the recorder: a property naming anyone else is a mismatch (M2).
    hashMatches =
      typeof storedHash === 'string' &&
      parsed.hash === storedHash &&
      parsed.hash === determinationHash({ ...record, decidedBy: parsed.decidedBy });
  } else if (propertyErased) {
    hashMatches = parsed.hash === determinationHash(record);
  } else {
    hashMatches =
      parsed.decidedBy === record.decidedBy && parsed.hash === determinationHash(record);
  }
  return fieldsMatch && hashMatches ? 'ok' : 'mismatch';
}

/** True when the record's recorder was erased, so checkMirror needs the stored hash. */
export const recordErased = (record: DeterminationRecord) => record.decidedBy === ERASED_ACCOUNT;

/**
 * The safety net reopens unless a valid record backs the ticket. 'no-property' means the record
 * exists and only the mirror is missing: the ticket was evaluated, so it is not reopened.
 */
export const needsReopen = (state: MirrorState) => state !== 'ok' && state !== 'no-property';

export function daysSince(dayZero: string, today: string): number {
  return Math.max(0, Math.round((Date.parse(today) - Date.parse(dayZero)) / 86_400_000));
}

export function toView(
  record: DeterminationRecord,
  decidedByName: string | null,
): DeterminationView {
  return {
    recordId: record.id,
    outcome: record.outcome,
    path: record.path,
    decidedBy: record.decidedBy,
    decidedByName,
    decidedAt: record.decidedAt,
    allegationQuote: record.allegationQuote,
    categories: record.categories,
    ae: record.ae,
    dayZero: record.dayZero,
    dayZeroSource: record.dayZeroSource,
    rationale: record.rationale,
    reportabilityFlag: record.reportabilityFlag,
    triageMode: record.triageMode,
  };
}

/** Spec §6.1: only reviewers submit the full form; anyone may take an eligible fast path. */
export function authorizationError(
  input: Pick<DeterminationInput, 'path'>,
  context: { isReviewer: boolean; fastPath: { eligible: boolean; reason: string } },
): string | null {
  if (input.path === 'fast') return context.fastPath.eligible ? null : context.fastPath.reason;
  return context.isReviewer ? null : REVIEWER_REQUIRED;
}
