import { z } from 'zod';
import { ISSUE_KEY_RE } from './settings';

/** Why a triage job was pushed (spec §5.1 step 4). 'stale' comes from the panel. */
export const TRIAGE_REASONS = [
  'created',
  'commented',
  'updated',
  'rerun',
  'stale',
  'reopened',
] as const;
export type TriageReason = (typeof TRIAGE_REASONS)[number];

export const TriageJobSchema = z.object({
  issueKey: z.string().regex(ISSUE_KEY_RE),
  reason: z.enum(TRIAGE_REASONS),
  requestedAt: z.number().int().nonnegative(),
  requestedBy: z.string().max(128).nullable(),
});
export type TriageJob = z.infer<typeof TriageJobSchema>;

export const EVAL_SETS = ['dev', 'dev2', 'blind'] as const;

export const EvalJobSchema = z.object({
  runId: z.string().min(1).max(64),
  set: z.enum(EVAL_SETS),
  startedBy: z.string().max(128),
});
export type EvalJob = z.infer<typeof EvalJobSchema>;

/** One slice of a Night round scan (spec §6.2); `part` counts the queue hops, so a runaway stops. */
export const ScanJobSchema = z.object({
  scanId: z.string().min(1).max(64),
  part: z.number().int().min(0).max(100),
});
export type ScanJob = z.infer<typeof ScanJobSchema>;
