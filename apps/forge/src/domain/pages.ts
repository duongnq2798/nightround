export interface Page<T> {
  values: T[];
  total: number;
}

/** Reads pages from startAt 0 until an empty page, the reported total, or `max` items. */
export async function collectPages<T>(
  read: (startAt: number) => Promise<Page<T>>,
  max = 1000,
): Promise<T[]> {
  const all: T[] = [];
  while (all.length < max) {
    const page = await read(all.length);
    all.push(...page.values);
    if (page.values.length === 0 || all.length >= page.total) break;
  }
  return all.slice(0, max);
}

/**
 * Reads an issue and its comments at the same time. A missing issue gives null even when the
 * comment read failed, since that read fails for the same reason.
 */
export async function readWithComments<I, C>(
  issue: () => Promise<I | null>,
  comments: () => Promise<C>,
): Promise<{ issue: I; comments: C } | null> {
  const pending = comments();
  pending.catch(() => undefined);
  const found = await issue();
  if (found === null) return null;
  return { issue: found, comments: await pending };
}
