import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

// The Task 9 UI note budget (premium-product-ui): every file of the panel build, gzip, at most
// 200 KB. `npm run check` builds before it tests, so the build is here when this runs.
const BUDGET_BYTES = 200 * 1024;
const dist = fileURLToPath(new URL('../../static/app/dist/panel', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe('panel bundle budget', () => {
  it('ships at most 200 KB gzip across every file of the build', () => {
    expect(existsSync(dist), 'build the app first: npm run build -w @nightround/forge').toBe(true);
    const gzip = files(dist).reduce((sum, file) => sum + gzipSync(readFileSync(file)).length, 0);
    expect(gzip).toBeLessThanOrEqual(BUDGET_BYTES);
  });
});
