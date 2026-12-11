// Runs the Astro CLI with its telemetry switched off, the same on every platform.
// Usage: node scripts/astro.ts build | dev | preview
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const pkg = createRequire(import.meta.url).resolve('astro/package.json');
const bin = join(dirname(pkg), 'bin', 'astro.mjs');
const result = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' },
});
process.exit(result.status ?? 1);
