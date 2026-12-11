// Copies build inputs that live elsewhere in the repo into gitignored folders of apps/site:
// the latin variable fonts from the @fontsource-variable packages (Task 3) and, from Task 9, the
// Marketplace images. Run by `npm run build` and `npm run dev` before Astro.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('..', import.meta.url));
const root = join(site, '..', '..');

export const COPIES: [from: string, to: string][] = [
  [
    'node_modules/@fontsource-variable/newsreader/files/newsreader-latin-wght-normal.woff2',
    'src/assets/fonts/newsreader-latin-wght-normal.woff2',
  ],
  [
    'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
    'src/assets/fonts/inter-latin-wght-normal.woff2',
  ],
  [
    'node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2',
    'src/assets/fonts/jetbrains-mono-latin-wght-normal.woff2',
  ],
];

for (const [from, to] of COPIES) {
  const source = join(root, from);
  if (!existsSync(source)) throw new Error(`copy-assets: missing ${from}`);
  const target = join(site, to);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
}
console.log(`copy-assets: ${COPIES.length} files`);
