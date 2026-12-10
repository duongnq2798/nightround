import { z } from 'zod';
import { SCHEMA_VERSION } from './keys.js';
import { CATEGORIES, OUTCOMES, TRI, VERDICTS } from './vocab.js';

export const CategorySchema = z.enum(CATEGORIES);

export const EvidenceSchema = z.object({
  quote: z.string().min(1).max(300),
  source: z.string().min(1).max(64),
  author: z.string().max(128).optional(),
  at: z.string().max(40).optional(),
});

export const UdiRefSchema = z.object({
  issuer: z.enum(['GS1', 'HIBCC']),
  di: z.string().min(1).max(40),
  lot: z.string().max(40).optional(),
  serial: z.string().max(40).optional(),
  expiry: z.iso.date().optional(),
  valid: z.boolean(),
});

export const AeFactsSchema = z.object({
  death: z.enum(TRI),
  seriousInjury: z.enum(TRI),
  malfunction: z.enum(TRI),
});

export const TriagePropertySchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    verdict: z.enum(VERDICTS),
    score: z.number().int().min(0).max(100),
    harmSignal: z.boolean(),
    howTo: z.boolean(),
    categories: z.array(CategorySchema).max(7),
    evidence: z.array(EvidenceSchema).max(3),
    ae: AeFactsSchema.nullable(),
    udis: z.array(UdiRefSchema).max(5),
    lots: z.array(z.string().max(40)).max(5),
    rulesVersion: z.string().min(1),
    model: z.string().nullable(),
    mode: z.enum(['hybrid', 'rules-only']),
    rationale: z.string().max(400).nullable().optional(),
    contentHash: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
    at: z.iso.datetime(),
  })
  .meta({
    title: 'nightround-triage',
    description: 'Screening suggestion written by Nightround on a Jira issue. Not a determination.',
  });

export const DeterminationPropertySchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    outcome: z.enum(OUTCOMES),
    path: z.enum(['fast', 'reviewer']),
    decidedBy: z.string().min(1).max(128).meta({
      description:
        'The Atlassian account ID of the person who recorded the determination, or `erased-account` once that account was closed and erased. `erased-account` is not an account: do not look it up as a user.',
    }),
    decidedAt: z.iso.datetime(),
    recordId: z.string().min(1).max(64),
    hash: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .meta({
        description:
          'sha256 of the canonical JSON of the determination record as it was first written. Erasing a closed account does not change it, so it cannot be recomputed from an erased record.',
      }),
  })
  .meta({
    title: 'nightround-determination',
    description:
      'Mirror of the complaint determination record. The record in Nightround storage is the source of truth; `hash` lets integrations detect tampering.',
  });

export const SeedPropertySchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    id: z.string().min(1).max(64),
    historical: z.boolean(),
  })
  .meta({ title: 'nightround-seed', description: 'Marks Nightround demo data.' });

export const DeterminationInputSchema = z
  .object({
    issueKey: z.string().regex(/^[A-Z][A-Z0-9_]+-\d+$/),
    outcome: z.enum(OUTCOMES),
    path: z.enum(['fast', 'reviewer']),
    allegationQuote: z.string().max(300).optional(),
    categories: z.array(CategorySchema).max(7),
    ae: AeFactsSchema,
    dayZero: z.iso.date(),
    dayZeroSource: z.string().max(300),
    rationale: z.string().max(2000).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.outcome === 'NOT_COMPLAINT' && !value.rationale?.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['rationale'],
        message: 'A rationale is required when the request is not a complaint.',
      });
    }
    if (value.outcome === 'COMPLAINT' && !value.allegationQuote?.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['allegationQuote'],
        message: 'Quote the allegation that makes this a complaint.',
      });
    }
    if (value.outcome === 'COMPLAINT' && value.categories.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['categories'],
        message: 'Pick at least one deficiency category.',
      });
    }
    if (value.path === 'fast' && value.outcome !== 'NOT_COMPLAINT') {
      ctx.addIssue({
        code: 'custom',
        path: ['path'],
        message: 'The fast path can only record "not a complaint".',
      });
    }
  });

/**
 * The determination record Nightround stores in Forge SQL, append-only (spec §4.2). It is the source
 * of truth: `nightround-determination` mirrors it, and the property's `hash` is
 * `determinationHash(record)` of the record as it was first written. When the recorder's Atlassian
 * account is closed, `decidedBy` becomes `erased-account` in both copies and neither hash is
 * recomputed (spec 2026-12-11, personal data reporting).
 */
export const DeterminationRecordSchema = z.strictObject({
  id: z.string().min(1).max(64),
  issueKey: z.string().regex(/^[A-Z][A-Z0-9_]+-\d+$/),
  outcome: z.enum(OUTCOMES),
  allegationQuote: z.string().max(300).nullable(),
  categories: z.array(CategorySchema).max(7),
  ae: AeFactsSchema,
  dayZero: z.iso.date(),
  dayZeroSource: z.string().max(300),
  rationale: z.string().max(2000).nullable(),
  reportabilityFlag: z.boolean(),
  path: z.enum(['fast', 'reviewer']),
  triageMode: z.enum(['hybrid', 'rules-only']),
  decidedBy: z.string().min(1).max(128),
  decidedAt: z.iso.datetime(),
  supersedesId: z.string().min(1).max(64).nullable(),
});

export type TriageProperty = z.infer<typeof TriagePropertySchema>;
export type DeterminationProperty = z.infer<typeof DeterminationPropertySchema>;
export type SeedProperty = z.infer<typeof SeedPropertySchema>;
export type DeterminationInput = z.infer<typeof DeterminationInputSchema>;
export type DeterminationRecord = z.infer<typeof DeterminationRecordSchema>;
export type UdiRef = z.infer<typeof UdiRefSchema>;

/** Spec §4.2: flag when a complaint has any adverse-event fact that is YES or UNKNOWN. */
export function needsReportabilityAssessment(
  input: Pick<DeterminationInput, 'outcome' | 'ae'>,
): boolean {
  if (input.outcome !== 'COMPLAINT') return false;
  return Object.values(input.ae).some((fact) => fact !== 'NO');
}
