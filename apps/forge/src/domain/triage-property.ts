import {
  type Evidence,
  SCHEMA_VERSION,
  type TriageProperty,
  TriagePropertySchema,
  type UdiRef,
} from '@nightround/contract';
import { hashRecord } from '@nightround/contract/hash';
import type { TriageResult } from '@nightround/screening';
import { z } from 'zod';

/** The writer is strict at the top level (Plan 1 handoff): a stray key fails the write. */
export const TriagePropertyWriteSchema = z.strictObject(TriagePropertySchema.shape);

const clip = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max - 1)}…`;

/** Spec §4.5: no names, so the comment author is never stored. */
function storedEvidence(evidence: Evidence) {
  return {
    quote: clip(evidence.quote, 300),
    source: evidence.source.slice(0, 64),
    ...(evidence.at ? { at: evidence.at.slice(0, 40) } : {}),
  };
}

export function buildTriageProperty(
  result: TriageResult,
  ids: { udis: UdiRef[]; lots: string[] },
  contentHash: string,
  at: string,
): TriageProperty {
  return TriagePropertyWriteSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    verdict: result.verdict,
    score: Math.max(0, Math.min(100, Math.round(result.score))),
    harmSignal: result.harmSignal,
    howTo: result.howTo,
    categories: result.categories,
    evidence: result.evidence.slice(0, 3).map(storedEvidence),
    ae: result.ae,
    udis: ids.udis,
    lots: ids.lots,
    rulesVersion: result.rulesVersion,
    model: result.model,
    mode: result.mode,
    rationale: result.rationale ? clip(result.rationale, 400) : null,
    contentHash,
    at,
  });
}

export function parseTriageProperty(value: unknown): TriageProperty | null {
  const parsed = TriagePropertySchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * The triage property, only when it is the one Nightround last wrote: its hash matches the mark
 * the triage job stored in the app's storage. Anyone who can edit a request can write the
 * property, and a forged "unlikely" would otherwise open the fast path (final review I2).
 */
export function trustedTriage(raw: unknown, mark: string | null): TriageProperty | null {
  if (raw == null || mark === null) return null;
  return hashRecord(raw) === mark ? parseTriageProperty(raw) : null;
}
