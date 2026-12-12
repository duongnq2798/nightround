import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALLOWED_HOSTS, SITE_HOST, SITE_URL } from '../src/data/links.ts';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

describe('the site host is one value', () => {
  it('is nightround-app.vercel.app, not the unrelated nightround.vercel.app', () => {
    expect(SITE_HOST).toBe('nightround-app.vercel.app');
    expect(SITE_URL).toBe(`https://${SITE_HOST}`);
  });

  it('is the Astro config site, the allowed host and the mask keep host', () => {
    const config = read('../astro.config.mjs');
    expect(config).toContain("import { SITE_URL } from './src/data/links.ts'");
    expect(config).toMatch(/\bsite: SITE_URL\b/);
    expect(config).not.toMatch(/vercel\.app/);
    expect(ALLOWED_HOSTS).toContain(SITE_HOST);
    const mask = read('../scripts/mask-vercel.sed');
    const kept = mask.match(/nightround-app\.vercel\.app/g) ?? [];
    expect(kept.length).toBeGreaterThan(0);
    expect(mask).toContain(SITE_HOST.replaceAll('.', '\\.'));
    expect(mask).not.toMatch(/nightround\.vercel/);
  });

  it('deploys the project named after the host', () => {
    const deploy = read('../scripts/deploy.sh');
    expect(deploy).toContain(`--project ${SITE_HOST.split('.')[0]}`);
  });
});
