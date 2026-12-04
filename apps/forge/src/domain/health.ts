/** Where a triage ran: on one request as it changed, or inside a Night round scan. */
export const TRIAGE_SOURCES = ['live', 'night-round'] as const;
export type TriageSource = (typeof TRIAGE_SOURCES)[number];

/** Screening reasons that mean "no LLM answer"; when the app's budget caused one, it is named. */
const WITHHELD = new Set(['no-llm', 'llm-error']);

/**
 * P2: the closed list of metric names a triage can count; never ticket text. `budget` is the
 * app's own refusal (domain/budget.ts llmAllowed): when it withheld or stopped the LLM, Health
 * counts 'cap' or 'kill-switch' rather than the screening package's 'no-llm' or 'llm-error'.
 */
export function triageMetrics(
  source: TriageSource,
  r: {
    mode: 'hybrid' | 'rules-only';
    fallbackReason: string | null;
    cached: boolean;
    budget?: 'cap' | 'kill-switch' | null;
  },
): string[] {
  const out = [`triage.${source}`, `triage.${source}.mode.${r.mode}`];
  if (r.fallbackReason !== null) {
    const reason = r.budget && WITHHELD.has(r.fallbackReason) ? r.budget : r.fallbackReason;
    out.push(`triage.${source}.fallback.${reason}`);
  }
  if (r.cached) out.push(`triage.${source}.cached`);
  return out;
}

/**
 * P1, Review Focus 3: a class name and an HTTP status, never the message. A minified bundle can
 * mangle `constructor.name`, so a subclass's own `name` wins when it is set to something else.
 */
export function errorKind(error: unknown): string {
  let name: string = typeof error;
  if (error instanceof Error) {
    const own = typeof error.name === 'string' && error.name !== 'Error' ? error.name : '';
    name = own || error.constructor?.name || 'Error';
  }
  const carrier = error as { status?: unknown; reply?: { status?: unknown } } | null | undefined;
  const status = carrier?.reply?.status ?? carrier?.status;
  return (typeof status === 'number' ? `${name} ${status}` : name).slice(0, 64);
}
