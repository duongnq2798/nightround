// Hashes every inline <script> and <style> of the built pages into the Content-Security-Policy
// of vercel.json, so the policy needs no 'unsafe-inline'. Run by `npm run build` after Astro.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('..', import.meta.url));

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

const hash = (body: string) =>
  `'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`;

export function inlineHashes(html: string): { scripts: string[]; styles: string[] } {
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1] ?? '')
    .filter((body) => body.length > 0)
    .map(hash);
  const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) =>
    hash(m[1] ?? ''),
  );
  return { scripts: [...new Set(scripts)].sort(), styles: [...new Set(styles)].sort() };
}

function htmlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return htmlFiles(path);
    return path.endsWith('.html') ? [path] : [];
  });
}

export function buildCsp(distDir: string): string {
  const scripts = new Set<string>();
  const styles = new Set<string>();
  for (const page of htmlFiles(distDir)) {
    const h = inlineHashes(readFileSync(page, 'utf8'));
    for (const s of h.scripts) scripts.add(s);
    for (const s of h.styles) styles.add(s);
  }
  return [
    "default-src 'self'",
    ["script-src 'self'", ...[...scripts].sort()].join(' '),
    ["style-src 'self'", ...[...styles].sort()].join(' '),
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join('; ');
}

export function writeCsp(siteDir = site): void {
  const path = join(siteDir, 'vercel.json');
  const config = JSON.parse(readFileSync(path, 'utf8')) as VercelConfig;
  const header = config.headers
    .find((h) => h.source === '/(.*)')
    ?.headers.find((h) => h.key === 'Content-Security-Policy');
  if (!header) throw new Error('vercel.json has no Content-Security-Policy header for /(.*)');
  header.value = buildCsp(join(siteDir, 'dist'));
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
  console.log('csp: vercel.json updated');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) writeCsp();
