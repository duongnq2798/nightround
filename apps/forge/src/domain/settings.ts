import { SeedPropertySchema } from '@nightround/contract';
import { z } from 'zod';
import { DEFAULT_DAILY_LLM_CAP } from './budget';

export const PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]{1,9}$/;
export const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

/** KVS `settings` (spec §4.4). Plan 4 adds the scan window and the lot threshold. */
export const SettingsSchema = z.object({
  protectedProjects: z.array(z.string().regex(PROJECT_KEY_RE)).max(20).default([]),
  reviewers: z.array(z.string().min(1).max(128)).max(100).default([]),
  dailyLlmCap: z.number().int().min(0).max(10000).default(DEFAULT_DAILY_LLM_CAP),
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

/** KVS `setup`. Plan 4's wizard writes it; Plan 3 reads only the seeding flag. */
export const SetupSchema = z.object({ seedingInProgress: z.boolean().default(false) });
export type Setup = z.infer<typeof SetupSchema>;

export function parseSetup(value: unknown): Setup {
  const parsed = SetupSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : SetupSchema.parse({});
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
