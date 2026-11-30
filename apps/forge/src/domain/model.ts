/** Spec §5.3: the newest ACTIVE Haiku from list(); this model when there is none. */
export const FALLBACK_MODEL = 'claude-sonnet-4-6';

export interface ModelInfo {
  model: string;
  status: string;
}

type Version = [number, number, number];

/** [major, minor, date] from a name such as claude-haiku-5-5 or claude-haiku-4-5-20251001. */
export function haikuVersion(name: string): Version | null {
  const match = /^claude-haiku-(\d+)(?:-(\d{1,2}))?(?:-(\d{8}))?$/.exec(name);
  if (!match) return null;
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)];
}

const compare = (a: Version, b: Version) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** Compares versions as numbers, so claude-haiku-10 ranks above claude-haiku-5-5. */
export function chooseModel(models: ModelInfo[]): string {
  let best: { name: string; version: Version } | null = null;
  for (const m of models) {
    if (m.status.toLowerCase() !== 'active') continue;
    const version = haikuVersion(m.model);
    if (!version) continue;
    if (!best || compare(version, best.version) > 0) best = { name: m.model, version };
  }
  return best?.name ?? FALLBACK_MODEL;
}
