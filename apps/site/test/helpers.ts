import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// `npm run check` builds before it tests, so the site build is here when the tests run.
export const siteDir = fileURLToPath(new URL('..', import.meta.url));
export const distDir = join(siteDir, 'dist');
export const BUILD_FIRST = 'build the site first: npm run build -w @nightround/site';

export function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

export const indexHtml = () => readFileSync(join(distDir, 'index.html'), 'utf8');
