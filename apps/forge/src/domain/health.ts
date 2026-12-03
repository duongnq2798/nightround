/** Where a triage ran: on one request as it changed, or inside a Night round scan. */
export const TRIAGE_SOURCES = ['live', 'night-round'] as const;
export type TriageSource = (typeof TRIAGE_SOURCES)[number];

/** P2: the closed list of metric names a triage can count; never ticket text. */
export function triageMetrics(
  source: TriageSource,
  r: { mode: 'hybrid' | 'rules-only'; fallbackReason: string | null; cached: boolean },
): string[] {
  const out = [`triage.${source}`, `triage.${source}.mode.${r.mode}`];
  if (r.fallbackReason !== null) out.push(`triage.${source}.fallback.${r.fallbackReason}`);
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
