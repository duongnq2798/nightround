import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCsp, inlineHashes } from '../scripts/csp.ts';
import { distDir, siteDir } from './helpers.ts';

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[];
}
const config = JSON.parse(readFileSync(join(siteDir, 'vercel.json'), 'utf8')) as VercelConfig;
const all = config.headers.find((h) => h.source === '/(.*)')?.headers ?? [];
const header = (key: string) => all.find((h) => h.key === key)?.value;

describe('security headers', () => {
  it('hashes inline scripts and styles', () => {
    const h = inlineHashes('<script>a()</script><script src="/x.js"></script><style>b{}</style>');
    expect(h.scripts).toHaveLength(1);
    expect(h.styles).toHaveLength(1);
    expect(h.scripts[0]).toMatch(/^'sha256-[A-Za-z0-9+/]+=*'$/);
  });

  it('carries the CSP of the current build', () => {
    expect(header('Content-Security-Policy')).toBe(buildCsp(distDir));
  });

  it('keeps the CSP strict', () => {
    const csp = header('Content-Security-Policy') ?? '';
    for (const directive of [
      "default-src 'self'",
      "img-src 'self' data:",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'none'",
    ]) {
      expect(csp).toContain(directive);
    }
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|\*/);
  });

  it('sets the other headers', () => {
    expect(header('Referrer-Policy')).toBe('no-referrer');
    expect(header('X-Content-Type-Options')).toBe('nosniff');
    for (const feature of ['camera', 'microphone', 'geolocation']) {
      expect(header('Permissions-Policy')).toContain(`${feature}=()`);
    }
  });

  it('has no style attributes in the HTML (the CSP would block them)', () => {
    expect(readFileSync(join(distDir, 'index.html'), 'utf8')).not.toMatch(/\sstyle="/);
  });
});
