/**
 * A fake of the @forge/kvs batch calls, shaped like the live service: a key
 * that does not exist comes back in failedKeys with error.code NOT_FOUND
 * (https://developer.atlassian.com/platform/forge/storage-reference/kvs-errorhandling/).
 */
export interface FakeBatchGetResult {
  successfulKeys: { key: string; value: unknown }[];
  failedKeys: { key: string; error: { code: string; message: string } }[];
}

export class FakeKvs {
  readonly store = new Map<string, unknown>();
  /** Keys that fail with another code, to mimic a service error. */
  readonly failing = new Map<string, string>();

  /** Every batchGet call, as the keys it asked for. */
  readonly batchGets: string[][] = [];

  async set(key: string, value: unknown): Promise<void> {
    this.store.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async batchDelete(items: { key: string }[]) {
    for (const { key } of items) this.store.delete(key);
    return { successfulKeys: items, failedKeys: [] };
  }

  /** kvs.query().where('key', beginsWith(prefix)): one page holds every match. */
  query() {
    let prefix = '';
    const builder = {
      where: (_field: string, condition: { beginsWith: string }) => {
        prefix = condition.beginsWith;
        return builder;
      },
      limit: () => builder,
      cursor: () => builder,
      getMany: async () => ({
        results: [...this.store]
          .filter(([key]) => key.startsWith(prefix))
          .map(([key, value]) => ({ key, value })),
        nextCursor: undefined,
      }),
    };
    return builder;
  }

  async batchGet(items: { key: string }[]): Promise<FakeBatchGetResult> {
    this.batchGets.push(items.map((i) => i.key));
    const result: FakeBatchGetResult = { successfulKeys: [], failedKeys: [] };
    for (const { key } of items) {
      const code = this.failing.get(key);
      if (code) {
        result.failedKeys.push({ key, error: { code, message: `${code} for ${key}` } });
      } else if (this.store.has(key)) {
        result.successfulKeys.push({ key, value: this.store.get(key) });
      } else {
        result.failedKeys.push({ key, error: { code: 'NOT_FOUND', message: 'Key not found' } });
      }
    }
    return result;
  }
}
