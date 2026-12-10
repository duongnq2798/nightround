import { SeedPropertySchema } from '@nightround/contract';
import { z } from 'zod';
import { DEFAULT_DAILY_LLM_CAP } from './budget';
import { normalizeRegimes, REGIMES } from './reporting';

export const PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]{1,9}$/;
export const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

/** Look-back windows the Night round offers, in days. */
export const SCAN_WINDOWS = [30, 90, 365] as const;

/** KVS `settings` (spec §4.4). */
export const SettingsSchema = z.object({
  protectedProjects: z.array(z.string().regex(PROJECT_KEY_RE)).max(20).default([]),
  reviewers: z.array(z.string().min(1).max(128)).max(100).default([]),
  dailyLlmCap: z.number().int().min(0).max(10000).default(DEFAULT_DAILY_LLM_CAP),
  scanWindowDays: z.union([z.literal(30), z.literal(90), z.literal(365)]).default(90),
  lotThreshold: z.number().int().min(1).max(50).default(3),
  /**
   * Spec 2026-12-11: the regimes whose reporting clocks show, FDA, EU MDR or both. A value the
   * app never writes reads as both, without resetting the other settings.
   */
  reportingRegimes: z
    .array(z.enum(REGIMES))
    .min(1)
    .transform(normalizeRegimes)
    .catch(() => [...REGIMES]),
});
export type Settings = z.infer<typeof SettingsSchema>;

export function parseSettings(value: unknown): Settings {
  const parsed = SettingsSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : SettingsSchema.parse({});
}

export const isProtected = (settings: Settings, projectKey: string) =>
  settings.protectedProjects.includes(projectKey);
export const isReviewer = (settings: Settings, accountId: string) =>
  settings.reviewers.includes(accountId);

/** How long one demo-load batch keeps the seeding flag alive (Review Focus 3). */
export const SEEDING_LEASE_MS = 120_000;

/** KVS `setup`: the seeding flag, the demo-data record and the device registry choice (spec §4.4). */
export const SetupSchema = z.object({
  seedingInProgress: z.boolean().default(false),
  seedingUntil: z.iso.datetime().nullable().default(null),
  demo: z
    .object({
      projectKey: z.string(),
      loaded: z.number().int(),
      total: z.number().int(),
      finishedAt: z.iso.datetime().nullable(),
    })
    .nullable()
    .default(null),
  devices: z
    .object({
      registry: z.enum(['assets', 'sql']),
      schemaId: z.string().optional(),
      productTypeId: z.string().optional(),
      lotTypeId: z.string().optional(),
      reason: z.string().max(300).optional(),
    })
    .nullable()
    .default(null),
});
export type Setup = z.infer<typeof SetupSchema>;

export function parseSetup(value: unknown): Setup {
  const parsed = SetupSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : SetupSchema.parse({});
}

/** Review Focus 3: the flag counts only until seedingUntil; a flag with no time counts (Plan 3 data). */
export function seedingActive(setup: Setup, now: Date): boolean {
  if (!setup.seedingInProgress) return false;
  return setup.seedingUntil === null || now.getTime() < Date.parse(setup.seedingUntil);
}

/**
 * Seeding pauses live triage and the safety net only for the demo project being loaded; every
 * other protected project behaves as if no load were running. Plan 3 data has no demo project
 * (`setup.demo` is null), so there the flag keeps its global meaning.
 */
export function seedingActiveFor(setup: Setup, projectKey: string, now: Date): boolean {
  if (!seedingActive(setup, now)) return false;
  return setup.demo === null || setup.demo.projectKey === projectKey;
}

/** KVS `gate`: the last gate status read per project, for the panel's "Gate not active" line. */
export const GateRecordSchema = z.object({
  state: z.enum(['gated', 'partly-gated', 'not-gated']),
  notGatedIssueTypeIds: z.array(z.string()).max(200),
  checkedAt: z.iso.datetime(),
});
export type GateRecord = z.infer<typeof GateRecordSchema>;

export function parseGateRecords(value: unknown): Record<string, GateRecord> {
  const parsed = z.record(z.string(), GateRecordSchema).safeParse(value ?? {});
  return parsed.success ? parsed.data : {};
}

/** null when the project's gate was never read. */
export function gateActiveFor(
  records: Record<string, GateRecord>,
  projectKey: string,
  issueTypeId: string,
): boolean | null {
  const record = records[projectKey];
  if (!record) return null;
  return record.state !== 'not-gated' && !record.notGatedIssueTypeIds.includes(issueTypeId);
}

/** Demo data marked historical is never triaged and never reopened. */
export function isHistoricalSeed(value: unknown): boolean {
  const parsed = SeedPropertySchema.safeParse(value);
  return parsed.success && parsed.data.historical;
}

export const projectKeyOf = (issueKey: string) => issueKey.slice(0, issueKey.lastIndexOf('-'));
