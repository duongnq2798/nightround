// Copies the three eval sets into src/eval/data for the development-only measurement consumer.
// It never prints or parses them: the blind set is copied as bytes and stays unread.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(app, '..', '..');
const out = join(app, 'src', 'eval', 'data');
mkdirSync(out, { recursive: true });
for (const set of ['dev', 'dev2', 'blind']) {
  copyFileSync(join(root, 'eval', set, 'cases.json'), join(out, `${set}.json`));
}
console.log('copied 3 eval sets to src/eval/data');
