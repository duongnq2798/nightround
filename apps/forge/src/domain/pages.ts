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
