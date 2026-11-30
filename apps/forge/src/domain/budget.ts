/** Spec §5.3: LLM calls per installation per day, shared by live triage and Night round. */
export const DEFAULT_DAILY_LLM_CAP = 300;

export const utcDay = (date: Date) => date.toISOString().slice(0, 10);

/** The NIGHTROUND_LLM_ENABLED kill switch: false, 0, off or no turns the LLM off. */
export function llmEnabled(flag: string | undefined): boolean {
  if (flag === undefined) return true;
  return !['false', '0', 'off', 'no'].includes(flag.trim().toLowerCase());
}

export function llmAllowed(input: { flag: string | undefined; usedToday: number; cap: number }): {
  allowed: boolean;
  reason: 'kill-switch' | 'cap' | null;
} {
  if (!llmEnabled(input.flag)) return { allowed: false, reason: 'kill-switch' };
  if (input.usedToday >= input.cap) return { allowed: false, reason: 'cap' };
  return { allowed: true, reason: null };
}
