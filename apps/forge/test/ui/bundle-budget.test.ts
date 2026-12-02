import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

// The Task 9 UI note budget (premium-product-ui): every file of one Custom UI build, gzip, at most
// 200 KB. `npm run check` builds before it tests, so the builds are here when this runs.
const BUDGET_BYTES = 200 * 1024;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe('Custom UI bundle budget', () => {
  for (const ui of ['panel', 'admin', 'queue']) {
    it(`ships the ${ui} in at most 200 KB gzip across every file of its build`, () => {
      const dist = fileURLToPath(new URL(`../../static/app/dist/${ui}`, import.meta.url));
      expect(existsSync(dist), 'build the app first: npm run build -w @nightround/forge').toBe(
        true,
      );
      const gzip = files(dist).reduce((sum, file) => sum + gzipSync(readFileSync(file)).length, 0);
      expect(gzip).toBeLessThanOrEqual(BUDGET_BYTES);
    });
  }
});
