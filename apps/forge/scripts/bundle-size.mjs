// Prints each file's raw and gzip size under one or more build folders, then each folder's totals,
// and fails when a build passes the 200 KB gzip budget (test/ui/bundle-budget.test.ts holds the
// same gate for the panel, admin and queue builds).
// Usage: node scripts/bundle-size.mjs static/app/dist/panel [static/app/dist/admin ...]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_BYTES = 200 * 1024;
const roots = process.argv.slice(2);
if (roots.length === 0) throw new Error('usage: node scripts/bundle-size.mjs <dist dir> [...]');

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
let over = false;
for (const root of roots) {
  if (roots.length > 1) console.log(`# ${root.replaceAll('\\', '/')}`);
  let raw = 0;
  let gzip = 0;
  for (const file of files(root).sort()) {
    const body = readFileSync(file);
    const zipped = gzipSync(body).length;
    raw += body.length;
    gzip += zipped;
    console.log(
      `${relative(root, file).replaceAll('\\', '/')}  ${kb(body.length)}  gzip ${kb(zipped)}`,
    );
  }
  console.log(`total  ${kb(raw)}  gzip ${kb(gzip)}`);
  const within = gzip <= BUDGET_BYTES;
  console.log(`budget  ${kb(BUDGET_BYTES)} gzip: ${within ? 'within' : 'OVER'}`);
  over ||= !within;
}
if (over) process.exitCode = 1;
