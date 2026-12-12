import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { ALLOWED_HOSTS, SITE_URL } from '../src/data/links.ts';
import { BUILD_FIRST, distDir, files, indexHtml, siteDir } from './helpers.ts';

describe('built site', () => {
  it('has an English index page', () => {
    expect(existsSync(join(distDir, 'index.html')), BUILD_FIRST).toBe(true);
    expect(indexHtml()).toMatch(/<html lang="en"/);
  });

  it('has a 404 page', () => {
    expect(existsSync(join(distDir, '404.html')), BUILD_FIRST).toBe(true);
  });

  it('keeps the 404 page out of search results and gives it no canonical link', () => {
    const html = readFileSync(join(distDir, '404.html'), 'utf8');
    expect(html).toContain('<meta name="robots" content="noindex"');
    expect(html).not.toContain('rel="canonical"');
    expect(indexHtml()).toContain(`rel="canonical" href="${SITE_URL}/"`);
    expect(indexHtml()).not.toContain('noindex');
  });

  it('self-hosts the three fonts as woff2 and preloads only two', () => {
    const woff2 = files(distDir).filter((f) => f.endsWith('.woff2'));
    expect(woff2.length).toBe(3);
    const preloads =
      indexHtml().match(/<link(?=[^>]*rel="preload")(?=[^>]*as="font")[^>]*>/g) ?? [];
    expect(preloads.length).toBe(2);
    expect(indexHtml()).not.toMatch(/fonts\.(googleapis|gstatic)\.com|fontsource\.org/);
  });
});

const gz = (text: string | Buffer) => gzipSync(text).length;
const scripts = () => files(distDir).filter((f) => f.endsWith('.js'));

/** Static imports only (relative or root paths): `import(` (dynamic) is the island, loaded on intent. */
const staticImports = (code: string) =>
  [...code.matchAll(/(?:\bfrom\s*|\bimport\s*)["']((?:\.{1,2})?\/[^"']+\.js)["']/g)].map(
    (m) => m[1] as string,
  );
const resolveImport = (from: string, spec: string) =>
  spec.startsWith('/') ? join(distDir, spec) : join(dirname(from), spec);

function firstLoad(): { bytes: number; files: string[] } {
  const html = indexHtml();
  let total = 0;
  const queue: string[] = [];
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    const code = m[1] ?? '';
    total += gz(code);
    for (const spec of staticImports(code))
      queue.push(resolveImport(join(distDir, 'index.html'), spec));
  }
  queue.push(
    ...[...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((m) => join(distDir, m[1] as string)),
    ...[...html.matchAll(/<link\b[^>]*>/g)]
      .filter((m) => /\brel="modulepreload"/.test(m[0]))
      .map((m) => /\bhref="([^"]+)"/.exec(m[0])?.[1])
      .filter((href): href is string => href !== undefined)
      .map((href) => join(distDir, href)),
  );
  const seen = new Set<string>();
  while (queue.length > 0) {
    const file = queue.shift() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const code = readFileSync(file, 'utf8');
    total += gz(code);
    for (const spec of staticImports(code)) queue.push(resolveImport(file, spec));
  }
  return { bytes: total, files: [...seen] };
}

describe('JavaScript budgets', () => {
  it('ships no Node-only import in any script', () => {
    for (const file of scripts()) expect(readFileSync(file, 'utf8'), file).not.toContain('node:');
  });

  it('keeps first-load JavaScript within 1.5 kB gzip and never preloads the engine', () => {
    const { bytes, files: loaded } = firstLoad();
    expect(loaded.length, 'first-load script set is empty').toBeGreaterThan(0);
    expect(loaded.filter((f) => /island\./.test(f))).toEqual([]);
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThanOrEqual(1536);
  });

  it('keeps all JavaScript of the build within 60 kB gzip', () => {
    const total = scripts().reduce((sum, f) => sum + gz(readFileSync(f)), 0);
    expect(total).toBeLessThanOrEqual(60 * 1024);
  });

  it('builds the island as its own chunk', () => {
    expect(scripts().some((f) => /[\\/]island\.[^\\/]+\.js$/.test(f))).toBe(true);
  });
});

describe('page structure', () => {
  it('orders the sections as the spec does', () => {
    const html = indexHtml();
    const order = [
      'class="proof"',
      'class="site-header"',
      'id="hero-title"',
      'id="problem"',
      'id="in-jira"',
      'id="night-round"',
      'id="numbers"',
      'id="trust"',
      'id="install"',
      'class="site-footer"',
    ];
    const at = order.map((needle) => html.indexOf(needle));
    for (const [i, pos] of at.entries()) expect(pos, order[i]).toBeGreaterThan(-1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('links every figure to its source on GitHub', () => {
    const rows = indexHtml().split('data-figure=').slice(1);
    expect(rows.length).toBe(4);
    for (const row of rows)
      expect(row).toMatch(/href="https:\/\/github\.com\/[^"]+\/blob\/main\/docs\//);
  });

  it('serves the screenshots as AVIF and WebP with explicit sizes', () => {
    const html = indexHtml();
    expect(html.match(/type="image\/avif"/g)?.length).toBe(3);
    expect(html.match(/type="image\/webp"/g)?.length).toBeGreaterThanOrEqual(3);
    for (const img of html.match(/<img [^>]+>/g) ?? []) {
      expect(img).toMatch(/\bwidth="\d+"/);
      expect(img).toMatch(/\bheight="\d+"/);
      expect(img).toMatch(/\balt="[^"]+"/);
    }
  });
});

const TEXT = /\.(html|js|css|json|txt|xml|svg|ts|astro|mjs|md)$/;
const BUILT_TEXT = /\.(html|js|css|json|txt|xml|svg)$/;

/** The committed text files of the site (not node_modules, dist or .astro), plus its root config. */
const committedText = () => {
  const roots = ['src', 'scripts', 'test', 'public'].map((d) => join(siteDir, d));
  const config = ['package.json', 'astro.config.mjs', 'tsconfig.json', 'vercel.json'].map((f) =>
    join(siteDir, f),
  );
  return [...roots.flatMap((r) => files(r)), ...config].filter((f) => TEXT.test(f));
};

describe('repo checks on the build', () => {
  it('links only to allowed hosts and loads nothing from another host', () => {
    const html = indexHtml();
    for (const m of html.matchAll(/href="(https?:[^"]+)"/g)) {
      expect(ALLOWED_HOSTS, m[1]).toContain(new URL(m[1] as string).host);
    }
    expect(html).not.toMatch(/\ssrc="https?:/);
    expect(html).not.toMatch(/srcset="[^"]*https?:/);
  });

  it('contains no private data', () => {
    const patterns: [string, RegExp][] = [
      ['site hostname', /[a-z0-9-]+\.atlassian\.net/i],
      ['web trigger URL', /atlassian-dev\.net/i],
      ['account ID', /\d{6}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i],
      ['legacy account ID', /\b[0-9a-f]{24}\b/],
      ['email address', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/],
    ];
    const terms = (process.env.NIGHTROUND_PRIVATE_TERMS ?? '').split(',');
    try {
      terms.push(execSync('git config user.name', { encoding: 'utf8' }));
    } catch {
      // no git identity here (CI): the patterns still run
    }
    const names = terms.map((t) => t.trim()).filter((t) => t.length >= 3);
    for (const file of [...files(distDir).filter((f) => BUILT_TEXT.test(f)), ...committedText()]) {
      const text = readFileSync(file, 'utf8');
      for (const [what, re] of patterns) expect(re.test(text), `${what} in ${file}`).toBe(false);
      for (const name of names)
        expect(text.includes(name), `a private name in ${file}`).toBe(false);
    }
  });

  it('is English only (no Vietnamese letters in sources or output)', () => {
    // Written as escapes so this file holds no Vietnamese itself: the letters with a breve,
    // circumflex or horn, d with stroke, the Latin Extended Additional block of Vietnamese tones,
    // and the combining marks (so decomposed text is caught too).
    const vietnamese =
      /[\u0102\u0103\u00C2\u00E2\u0110\u0111\u00CA\u00EA\u00D4\u00F4\u01A0\u01A1\u01AF\u01B0\u1EA0-\u1EF9]|[\u0300-\u036F]/;
    const built = files(distDir).filter((f) => BUILT_TEXT.test(f));
    for (const file of [...committedText(), ...built]) {
      expect(vietnamese.test(readFileSync(file, 'utf8')), file).toBe(false);
    }
  });
});
