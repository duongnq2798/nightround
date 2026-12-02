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

  async batchGet(items: { key: string }[]): Promise<FakeBatchGetResult> {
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
