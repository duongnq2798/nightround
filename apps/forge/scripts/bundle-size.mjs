// Prints each file's raw and gzip size under a build folder, then the totals.
// Usage: node scripts/bundle-size.mjs static/app/dist/panel
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = process.argv[2];
if (!root) throw new Error('usage: node scripts/bundle-size.mjs <dist dir>');

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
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
