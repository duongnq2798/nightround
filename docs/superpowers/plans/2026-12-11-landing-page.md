# Nightround Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One static public page at `nightround.vercel.app` that tells a device maker's quality lead, in 60 seconds on a phone, what Nightround does, why to trust it, and how to start, with a live rules-engine demo in the first viewport.

**Architecture:** A new workspace `apps/site` built with Astro (static output). Every section is prerendered HTML and CSS. The only JavaScript on first load is a tiny loader; on the first sign of intent it imports one vanilla TypeScript island that runs `@nightround/screening` and `@nightround/udi` from the workspace sources, so the page runs the same engine as the Forge app. A pure adapter turns engine output into a view model, a pure renderer turns that into escaped HTML, and the island only wires the DOM.

**Tech Stack:** Astro 7.5.0 (static, `fonts` API, `astro:assets` Picture with sharp), TypeScript, Vitest (root config), Playwright 1.66.0 with @axe-core/playwright 4.14.1, Lighthouse 13.8.0, Vercel CLI.

**Spec:** `docs/superpowers/specs/2026-12-11-landing-page-design.md` (approved, PR #25). Read it with this plan; the plan argues from it.

## Global Constraints

- Node 24 or later (root `engines`). Exact versions: `astro@7.5.0`, `sharp@0.35.6`, `@fontsource-variable/newsreader@5.3.1`, `@fontsource-variable/inter@5.3.1`, `@fontsource-variable/jetbrains-mono@5.3.1`, `@playwright/test@1.66.0`, `@axe-core/playwright@4.14.1`, `lighthouse@13.8.0`. Install with `-E` (exact).
- Every committed file is English only. Chat with the user stays Vietnamese; nothing Vietnamese goes in the repo.
- Copy: plain English, no superlatives, no "AI-powered", and no number typed by hand where a constant or test can supply it (figures come from `src/data/figures.ts`, which a test checks against the evidence files).
- No analytics, trackers, cookies, third-party scripts or fonts. No request to any host other than the page's own (pinned in e2e). Vercel Analytics and Speed Insights stay off.
- No server code and no LLM in the browser. Pasted text never leaves the browser: not sent, not stored, not put in the URL, cleared on reload.
- JavaScript budgets: first load at most **1.5 kB gzip** (the intent loader only; the engine is never fetched before intent); all JavaScript of the build at most **60 kB gzip**. Lighthouse mobile 100/100/100/100 (median of 3), LCP at most 1.5 s, CLS 0, TBT at most 50 ms. WCAG 2.2 AA, axe clean. **No threshold is ever raised to pass.**
- `apps/forge` is not touched. `packages/screening` changes only in Task 1 (an export, no behaviour change).
- Colour tokens (final values, checked by `apps/site/test/tokens.test.ts`): paper `#f7f3ea`, surface `#fffdf8`, ink `#1c1b18`, ink-muted `#4a463e`, accent `#1d4f91`, accent-strong `#163e73`, on-accent `#ffffff`, mark `#f5d872`, mark-line `#8a6a00`, border `#857d6e`, danger `#9e2a1f`, night `#121722`, night-ink `#ece6d8`, night-muted `#b9b2a3`. Two radii: 4px and 10px.
- Proof of every live step is saved, masked, under `docs/superpowers/plans/2026-12-11-landing-page-evidence/` and committed. Never write the Vercel account name or the user's name into the repo.
- Public or irreversible steps (the first production deploy, changing the GitHub repo homepage) need the user's yes in chat first. Routine work does not.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Work happens on branch `feat/landing-page` (worktree per superpowers:using-git-worktrees); PRs into `main`.

### Rulings that refine the spec (recorded here so reviewers do not flag them)

1. **No `node:crypto` alias.** `@nightround/contract`'s main entry has no `node:crypto` (hashing is the `./hash` subpath, which the site never imports). Instead a test asserts the built JavaScript contains no `node:` string.
2. **"0 kB before intent"** is met as: the engine island is never requested before intent; the only first-load JavaScript is the intent loader (plus Vite's preload helper), at most 1.5 kB gzip, pinned by a test.
3. **Fonts** use Astro's `fonts` config with the local provider (files copied from the `@fontsource-variable` packages), `display: 'optional'` and Astro's metric-matched fallbacks, so a late font can never shift layout (CLS 0). Only Newsreader and Inter are preloaded.
4. **CSS is inlined** (`build.inlineStylesheets: 'always'`) to save a round trip for LCP; every inline `<style>` and `<script>` is hashed into the CSP by `scripts/csp.ts`, so the CSP stays strict without `'unsafe-inline'`.
5. **Mark sweep** animates absolutely positioned bars, one per line box, with `transform` and `opacity` only (an inline mark that wraps cannot be swept with a transform on itself).
6. **Test layout:** unit tests are `apps/site/test/*.test.ts` (picked up by the root Vitest config); e2e tests are `apps/site/test/e2e/*.spec.ts` (ignored by Vitest, run by Playwright). Scripts are TypeScript run directly by Node 24 (type stripping).
7. **Samples are given summary and description** (two segments), as the fixture holds them; pasted text is one `description` segment.

## Review Focus

1. **A click on a sample before the island has loaded** (slow network): the sample must run exactly once when the island arrives, with one announcement. Pinned in Task 11 (`demo.spec.ts`, "click before load").
2. **Pasted HTML or script** (`<img src=x onerror=alert(1)>`): it must show as text and never execute or create elements. Pinned in Task 7 (`render.test.ts`) and Task 11 (`demo.spec.ts`, "pasted HTML").
3. **The island chunk fails to load** (offline, blocked): the visitor sees the error state with a retry, and the textarea keeps the input. Pinned in Task 11 (`demo.spec.ts`, "island fails").
4. **Windows line breaks, curly quotes and an emoji at the 4,000-character edge**: marks must land on the same words the engine quotes (offsets index normalized text) and no lone surrogate may be left. Pinned in Task 6 (`adapter.test.ts`, "messy input").
5. **A long unbroken token** (a UDI string or URL) pasted at 390 px: no horizontal scroll; the ledger wraps. Pinned in Task 11 (`page.spec.ts`, "long token").

---

## File map

| Path | Responsibility | Task |
|---|---|---|
| `packages/screening/src/evidence.ts`, `src/index.ts` | Export `sentenceBounds` | 1 |
| `apps/site/package.json`, `astro.config.mjs`, `tsconfig.json`, `src/pages/index.astro`, `src/pages/404.astro`, `public/robots.txt` | Workspace and build | 2 |
| `apps/site/scripts/copy-assets.ts` | Copy fonts (Task 3) and images (Task 9) into gitignored folders | 3, 9 |
| `apps/site/src/styles/tokens.css`, `global.css`, `src/layouts/Base.astro` | Visual system, fonts, document head | 3 |
| `apps/site/src/data/links.ts`, `src/data/figures.ts` | Every outside link and every figure, with sources | 4 |
| `apps/site/scripts/pick-samples.ts`, `src/demo/samples.json` | The four demo samples, computed from the fixture | 5 |
| `apps/site/src/demo/adapter.ts` | Engine output to view model (pure) | 6 |
| `apps/site/src/icons.ts`, `src/demo/render.ts` | One icon set; view model to escaped HTML (pure) | 7 |
| `apps/site/src/demo/loader.ts`, `island.ts`, `sweep.ts`, `src/components/Demo.astro`, `Hero.astro` | Intent loading, DOM wiring, mark sweep | 8 |
| `apps/site/src/components/*.astro` (ProofLine, Header, Problem, InJira, NightBand, Numbers, Trust, Install, Footer) | The page sections | 9 |
| `apps/site/vercel.json`, `scripts/csp.ts`, `scripts/serve.ts` | Headers, CSP hashes, local server with the same headers | 10 |
| `apps/site/playwright.config.ts`, `test/e2e/*.spec.ts` | E2E, axe, screenshots | 11 |
| `apps/site/scripts/lighthouse.ts` | Lighthouse median of 3 | 12 |
| `apps/site/scripts/deploy.sh`, `scripts/mask-vercel.sed` | Vercel deploy and proof masking | 13 |
| `apps/site/test/*.test.ts` | Unit and built-output tests | each task |

---

### Task 1: Export `sentenceBounds` from the screening package

**Files:**
- Modify: `packages/screening/src/evidence.ts` (the `SENTENCE_STOPS` / `sentenceAround` block)
- Modify: `packages/screening/src/index.ts` (the evidence export line)
- Test: `packages/screening/test/evidence.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `sentenceBounds(text: string, start: number, end: number): { start: number; end: number }`, exported from `@nightround/screening`. Offsets index the same normalized text a `Match` indexes; the span is the sentence `evidenceFromMatches` quotes, trimmed, before the 300-character clip.

- [ ] **Step 1: Write the failing test**

Append to `packages/screening/test/evidence.test.ts`, and add `sentenceBounds` to its import from `@nightround/screening`:

```ts
describe('sentenceBounds', () => {
  const span = (text: string, word: string) => {
    const start = text.indexOf(word);
    const b = sentenceBounds(text, start, start + word.length);
    return text.slice(b.start, b.end);
  };

  it('returns the trimmed sentence around a match', () => {
    expect(span('First line. The cartridge leaked twice! Last part', 'leaked')).toBe(
      'The cartridge leaked twice!',
    );
  });

  it('runs to the end of the text when no stop follows', () => {
    expect(span('Hello. The pump stopped', 'stopped')).toBe('The pump stopped');
  });

  it('stops at a line break', () => {
    expect(span('Box label: X\nThe alarm went off\nThanks', 'alarm')).toBe('The alarm went off');
  });

  it('gives the span evidenceFromMatches quotes', () => {
    const raw = [
      {
        source: 'description',
        text: 'Hi.\n\nThe occlusion alarm went off and my glucose went up to 320. Can you help?',
      },
    ];
    const result = screenRules(raw);
    const [segment] = normalizeSegments(raw);
    if (!segment) throw new Error('no segment');
    const quotes = evidenceFromMatches(result.matches, raw).map((e) => e.quote);
    const spans = result.matches
      .filter((m) => !m.negated)
      .map((m) => {
        const b = sentenceBounds(segment.text, m.start, m.end);
        return segment.text.slice(b.start, b.end);
      });
    expect(quotes.length).toBeGreaterThan(0);
    for (const quote of quotes) expect(spans).toContain(quote);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run packages/screening/test/evidence.test.ts`
Expected: FAIL with `sentenceBounds is not a function` (or an import error naming `sentenceBounds`).

- [ ] **Step 3: Implement**

In `packages/screening/src/evidence.ts`, replace the block from `const SENTENCE_STOPS` through the end of `function sentenceAround` with:

```ts
const SENTENCE_STOPS = ['.', '!', '?', '\n'];

/** The untrimmed sentence around [start, end): after the last stop before it, through the first stop at or after its end. */
function rawSentence(text: string, start: number, end: number): { left: number; right: number } {
  const left = Math.max(...SENTENCE_STOPS.map((c) => text.lastIndexOf(c, start - 1))) + 1;
  const stops = SENTENCE_STOPS.map((c) => text.indexOf(c, end)).filter((i) => i !== -1);
  const right = stops.length > 0 ? Math.min(...stops) + 1 : text.length;
  return { left, right };
}

/**
 * The sentence around a match, as offsets into the same normalized text the match indexes, without
 * surrounding whitespace. evidenceFromMatches quotes this span, clipped to 300 characters.
 */
export function sentenceBounds(
  text: string,
  start: number,
  end: number,
): { start: number; end: number } {
  let { left, right } = rawSentence(text, start, end);
  while (left < right && /\s/.test(text.charAt(left))) left++;
  while (right > left && /\s/.test(text.charAt(right - 1))) right--;
  return { start: left, end: right };
}

function sentenceAround(text: string, start: number, end: number): string {
  const { left, right } = rawSentence(text, start, end);
  let sentence = text.slice(left, right).trim();
  if (sentence.length > MAX_QUOTE) {
    const from = Math.max(0, start - left - 120);
    sentence = sentence.slice(from, from + MAX_QUOTE).trim();
  }
  return sentence;
}
```

`sentenceAround` keeps its exact old behaviour (same `left` for the clip). `/\s/` and `String.prototype.trim` strip the same character set.

In `packages/screening/src/index.ts` change the evidence line to:

```ts
export { evidenceFromMatches, sentenceBounds, verifyEvidence } from './evidence.js';
```

- [ ] **Step 4: Run the tests to verify they pass, and nothing else moved**

Run: `npx vitest run packages/screening`
Expected: PASS, every existing screening test still green.

Run: `npm run build && npm run eval:dev && npm run eval:dev2`
Expected: build succeeds; both evals print the same figures as on `main` (no behaviour change).

- [ ] **Step 5: Commit**

```bash
git add packages/screening/src/evidence.ts packages/screening/src/index.ts packages/screening/test/evidence.test.ts
git commit -m "feat(screening): export sentenceBounds for offset-based marks

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The `apps/site` workspace builds a static page

**Files:**
- Create: `apps/site/package.json`, `apps/site/astro.config.mjs`, `apps/site/tsconfig.json`, `apps/site/src/pages/index.astro`, `apps/site/src/pages/404.astro`, `apps/site/public/robots.txt`
- Modify: `package.json` (root `build` script), `biome.json`, `.gitignore`
- Test: `apps/site/test/helpers.ts` (shared, not a test file), `apps/site/test/dist.test.ts`

**Interfaces:**
- Consumes: `@nightround/screening` and `@nightround/udi` sources through exact-match Vite aliases (same pattern as root `vitest.config.ts`).
- Produces: `npm run build -w @nightround/site` writes `apps/site/dist/index.html`; root `npm run build` runs it last, so `npm run check` builds the site before `npm test`.

- [ ] **Step 1: Write the failing test**

Create `apps/site/test/helpers.ts` (shared by the built-output tests; a test file must not import another test file, or its tests run twice):

```ts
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
```

Create `apps/site/test/dist.test.ts`:

```ts
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILD_FIRST, distDir, indexHtml } from './helpers.ts';

describe('built site', () => {
  it('has an English index page', () => {
    expect(existsSync(join(distDir, 'index.html')), BUILD_FIRST).toBe(true);
    expect(indexHtml()).toMatch(/<html lang="en"/);
  });

  it('has a 404 page', () => {
    expect(existsSync(join(distDir, '404.html')), BUILD_FIRST).toBe(true);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run apps/site/test/dist.test.ts`
Expected: FAIL with "build the site first".

- [ ] **Step 3: Create the workspace**

`apps/site/package.json`:

```json
{
  "name": "@nightround/site",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "The Nightround landing page: a static Astro site with one demo island.",
  "license": "MIT",
  "scripts": {
    "build": "tsc -p tsconfig.json --noEmit && astro build",
    "dev": "astro dev"
  },
  "dependencies": {
    "@nightround/screening": "*",
    "@nightround/udi": "*"
  }
}
```

Then install (from the repo root):

```bash
npm install -w @nightround/site -D -E astro@7.5.0 sharp@0.35.6
```

`apps/site/astro.config.mjs`:

```js
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';

const file = (path) => fileURLToPath(new URL(`../../packages/${path}`, import.meta.url));
const src = (name) => file(`${name}/src/index.ts`);

export default defineConfig({
  site: 'https://nightround.vercel.app',
  output: 'static',
  compressHTML: true,
  devToolbar: { enabled: false },
  build: { inlineStylesheets: 'always' },
  vite: {
    resolve: {
      // Exact matches, as in the root vitest.config.ts: the page runs the engine's own sources.
      alias: [
        { find: /^@nightround\/udi$/, replacement: src('udi') },
        { find: /^@nightround\/contract$/, replacement: src('contract') },
        { find: /^@nightround\/screening$/, replacement: src('screening') },
      ],
    },
  },
});
```

`apps/site/tsconfig.json` (type-checks the `.ts` files; `.astro` files hold markup only, logic lives in `.ts`):

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "composite": false,
    "declaration": false,
    "declarationMap": false,
    "sourceMap": false,
    "noEmit": true,
    "module": "Preserve",
    "moduleResolution": "Bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "types": ["node"]
  },
  "include": ["src/**/*.ts", "scripts/**/*.ts", "test/**/*.ts", "playwright.config.ts"]
}
```

`apps/site/src/pages/index.astro` (temporary; Task 9 replaces the body):

```astro
---
---
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Nightround</title>
  </head>
  <body>
    <h1>Is this support request a complaint?</h1>
  </body>
</html>
```

`apps/site/src/pages/404.astro` (temporary; Task 3 moves it onto the layout):

```astro
---
---
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Page not found · Nightround</title>
  </head>
  <body>
    <h1>Page not found</h1>
    <p><a href="/">Back to Nightround</a></p>
  </body>
</html>
```

`apps/site/public/robots.txt`:

```text
User-agent: *
Allow: /
```

- [ ] **Step 4: Wire the repo**

Root `package.json` `build` script becomes:

```json
"build": "tsc -b && npm run build -w @nightround/forge && npm run build -w @nightround/site",
```

`biome.json`: replace the `files.includes` array and add `overrides` (Biome reads only the frontmatter of `.astro` files, so template-only uses look unused):

```json
"files": {
  "includes": [
    "**",
    "!eval",
    "!packages/contract/schema",
    "!.claude",
    "!apps/site/.astro",
    "!apps/site/src/demo/samples.json",
    "!apps/site/vercel.json"
  ]
},
"overrides": [
  {
    "includes": ["**/*.astro"],
    "linter": {
      "rules": {
        "correctness": { "noUnusedVariables": "off", "noUnusedImports": "off" },
        "style": { "useConst": "off", "useImportType": "off" }
      }
    }
  }
],
```

Append to `.gitignore`:

```gitignore

# Landing page build inputs and outputs (apps/site)
apps/site/.astro/
apps/site/.deploy/
apps/site/src/assets/fonts/
apps/site/src/assets/marketplace/
apps/site/public/favicon.png
apps/site/public/og.png
apps/site/test-results/
apps/site/playwright-report/
```

- [ ] **Step 5: Build and run the test**

Run: `npm run build -w @nightround/site && npx vitest run apps/site/test/dist.test.ts`
Expected: Astro reports 2 pages built; tests PASS.

Run: `npm run lint`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add apps/site package.json package-lock.json biome.json .gitignore
git commit -m "feat(site): add the static Astro workspace for the landing page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Visual tokens, fonts and the document layout

**Files:**
- Create: `apps/site/src/styles/tokens.css`, `apps/site/src/styles/global.css`, `apps/site/src/layouts/Base.astro`, `apps/site/scripts/copy-assets.ts`
- Modify: `apps/site/astro.config.mjs` (add `fonts`), `apps/site/package.json` (scripts, font packages), `apps/site/src/pages/index.astro`, `apps/site/src/pages/404.astro`
- Test: `apps/site/test/tokens.test.ts`, `apps/site/test/dist.test.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: CSS custom properties `--paper --surface --ink --ink-muted --accent --accent-strong --on-accent --mark --mark-line --border --danger --night --night-ink --night-muted --radius-s --radius-l --frame --header-h`; font variables `--font-proclaim` (Newsreader), `--font-interface` (Inter), `--font-ledger` (JetBrains Mono); global classes `.frame`, `.section`, `.button`, `.button--primary`, `.visually-hidden`, `.skip`, `.m`, `.m--solid`, `.m--hollow`; layout `Base.astro` with props `{ title: string; description: string }`.

- [ ] **Step 1: Write the failing contrast test**

Create `apps/site/test/tokens.test.ts`:

```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');

function token(name: string): string {
  const value = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(css)?.[1];
  if (!value) throw new Error(`tokens.css has no hex value for ${name}`);
  return value;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

// [foreground, background, minimum ratio, what it is]
const PAIRS: [string, string, number, string][] = [
  ['--ink', '--paper', 7, 'body text'],
  ['--ink', '--surface', 7, 'body text on cards'],
  ['--ink', '--mark', 7, 'marked evidence text'],
  ['--night-ink', '--night', 7, 'night band body text'],
  ['--ink-muted', '--paper', 4.5, 'secondary text'],
  ['--ink-muted', '--surface', 4.5, 'secondary text on cards'],
  ['--night-muted', '--night', 4.5, 'night band secondary text'],
  ['--accent', '--paper', 4.5, 'links'],
  ['--accent', '--surface', 4.5, 'links on cards'],
  ['--on-accent', '--accent', 4.5, 'primary button text'],
  ['--on-accent', '--accent-strong', 4.5, 'primary button text on hover'],
  ['--danger', '--paper', 4.5, 'harm tag text'],
  ['--danger', '--surface', 4.5, 'harm tag text on cards'],
  ['--border', '--paper', 3, 'control borders'],
  ['--border', '--surface', 3, 'control borders on cards'],
  ['--accent', '--surface', 3, 'focus ring'],
  ['--mark-line', '--paper', 3, 'hollow mark outline'],
  ['--mark-line', '--surface', 3, 'hollow mark outline on cards'],
  ['--mark', '--night', 3, 'focus ring and marks in the night band'],
];

describe('colour tokens', () => {
  it.each(PAIRS)('%s on %s reaches %d:1 (%s)', (fg, bg, min) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(min);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run apps/site/test/tokens.test.ts`
Expected: FAIL with `ENOENT` for `tokens.css`.

- [ ] **Step 3: Write the tokens and global styles**

`apps/site/src/styles/tokens.css`:

```css
/* The visual tokens. Every pair used for text or controls is checked in test/tokens.test.ts. */
:root {
  --paper: #f7f3ea;
  --surface: #fffdf8;
  --ink: #1c1b18;
  --ink-muted: #4a463e;
  --accent: #1d4f91;
  --accent-strong: #163e73;
  --on-accent: #ffffff;
  --mark: #f5d872;
  --mark-line: #8a6a00;
  --border: #857d6e;
  --danger: #9e2a1f;
  --night: #121722;
  --night-ink: #ece6d8;
  --night-muted: #b9b2a3;

  --radius-s: 4px;
  --radius-l: 10px;
  --frame: 72rem;
  --header-h: 3.5rem;
  --ease: cubic-bezier(0.2, 0, 0, 1);
}
```

`apps/site/src/styles/global.css`:

```css
*,
*::before,
*::after {
  box-sizing: border-box;
}

html {
  scroll-padding-top: calc(var(--header-h) + 1rem);
  -webkit-text-size-adjust: 100%;
}

body {
  margin: 0;
  background: var(--paper);
  color: var(--ink);
  font: 400 1rem/1.6 var(--font-interface);
  overflow-wrap: break-word;
}

h1,
h2,
h3 {
  font-family: var(--font-proclaim);
  font-weight: 500;
  line-height: 1.15;
  margin: 0 0 0.75rem;
  text-wrap: balance;
}

h1 {
  font-size: clamp(2rem, 1.4rem + 3vw, 3.5rem);
}

h2 {
  font-size: clamp(1.5rem, 1.2rem + 1.5vw, 2.25rem);
}

h3 {
  font-size: 1.25rem;
}

p {
  margin: 0 0 1rem;
  max-width: 65ch;
}

a {
  color: var(--accent);
  text-underline-offset: 0.15em;
}

:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

img {
  display: block;
  max-width: 100%;
  height: auto;
}

.frame {
  width: min(100% - 2rem, var(--frame));
  margin-inline: auto;
}

.section {
  padding-block: 3rem;
}

@media (min-width: 64rem) {
  .section {
    padding-block: 5rem;
  }
}

.button {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.75rem;
  padding: 0 1rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-s);
  background: var(--surface);
  color: var(--ink);
  font: 600 0.9375rem/1.2 var(--font-interface);
  text-decoration: none;
  cursor: pointer;
}

.button--primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--on-accent);
}

.button--primary:hover {
  background: var(--accent-strong);
  border-color: var(--accent-strong);
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

.skip {
  position: absolute;
  left: 1rem;
  top: -4rem;
  z-index: 20;
  padding: 0.5rem 0.75rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-s);
}

.skip:focus {
  top: 0.5rem;
}

/* The mark: the page's one metaphor. */
.m {
  color: inherit;
  padding: 0.05em 0.15em;
  border-radius: var(--radius-s);
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}

.m--solid {
  background: var(--mark);
}

.m--hollow {
  background: transparent;
  box-shadow: inset 0 0 0 1.5px var(--mark-line);
}
```

- [ ] **Step 4: Copy the fonts and configure them**

Install the font packages:

```bash
npm install -w @nightround/site -D -E @fontsource-variable/newsreader@5.3.1 @fontsource-variable/inter@5.3.1 @fontsource-variable/jetbrains-mono@5.3.1
```

Check the latin variable files exist under these exact names (the copy script fails loudly if not):

```bash
ls node_modules/@fontsource-variable/newsreader/files/newsreader-latin-wght-normal.woff2 node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2 node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2
```

Create `apps/site/scripts/copy-assets.ts`:

```ts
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
```

`apps/site/package.json` scripts become:

```json
"scripts": {
  "build": "node scripts/copy-assets.ts && tsc -p tsconfig.json --noEmit && astro build",
  "dev": "node scripts/copy-assets.ts && astro dev"
},
```

In `apps/site/astro.config.mjs`, change the import to `import { defineConfig, fontProviders } from 'astro/config';` and add this key inside `defineConfig({ ... })`:

```js
  // Self-hosted latin subsets with Astro's metric-matched fallbacks. `optional` never swaps a font
  // in late, so text cannot shift (CLS 0).
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Newsreader',
      cssVariable: '--font-proclaim',
      display: 'optional',
      fallbacks: ['Georgia', 'serif'],
      options: {
        variants: [
          { src: ['./src/assets/fonts/newsreader-latin-wght-normal.woff2'], weight: '200 800', style: 'normal' },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: 'Inter',
      cssVariable: '--font-interface',
      display: 'optional',
      fallbacks: ['Arial', 'sans-serif'],
      options: {
        variants: [
          { src: ['./src/assets/fonts/inter-latin-wght-normal.woff2'], weight: '100 900', style: 'normal' },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: 'JetBrains Mono',
      cssVariable: '--font-ledger',
      display: 'optional',
      fallbacks: ['Courier New', 'monospace'],
      options: {
        variants: [
          { src: ['./src/assets/fonts/jetbrains-mono-latin-wght-normal.woff2'], weight: '100 800', style: 'normal' },
        ],
      },
    },
  ],
```

Confirm the local provider's option shape against the installed types before building: `grep -rn "variants" node_modules/astro/dist/assets/fonts/ --include=*.d.ts | head`. If `variants` is a top-level key of a font entry rather than under `options`, move each `variants` array up one level; nothing else changes.

- [ ] **Step 5: The layout**

Create `apps/site/src/layouts/Base.astro`:

```astro
---
import { Font } from 'astro:assets';
import '../styles/tokens.css';
import '../styles/global.css';

interface Props {
  title: string;
  description: string;
}
const { title, description } = Astro.props;
const canonical = new URL(Astro.url.pathname, Astro.site);
const ogImage = new URL('/og.png', Astro.site);
---
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{title}</title>
    <meta name="description" content={description} />
    <link rel="canonical" href={canonical} />
    <meta name="color-scheme" content="light" />
    <meta name="theme-color" content="#f7f3ea" />
    <link rel="icon" type="image/png" href="/favicon.png" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content={title} />
    <meta property="og:description" content={description} />
    <meta property="og:url" content={canonical} />
    <meta property="og:image" content={ogImage} />
    <meta name="twitter:card" content="summary_large_image" />
    <Font cssVariable="--font-proclaim" preload />
    <Font cssVariable="--font-interface" preload />
    <Font cssVariable="--font-ledger" />
  </head>
  <body>
    <a class="skip" href="#demo">Skip to the demo</a>
    <slot />
  </body>
</html>
```

Replace `apps/site/src/pages/index.astro` (still temporary):

```astro
---
import Base from '../layouts/Base.astro';
---
<Base
  title="Nightround: find the complaints hidden in Jira Service Management requests"
  description="Nightround reads Jira Service Management requests, finds the ones that describe a medical device complaint, and quotes the sentence that makes each one a complaint."
>
  <main id="main" class="frame section">
    <h1>Is this support request a complaint?</h1>
  </main>
</Base>
```

Replace `apps/site/src/pages/404.astro`:

```astro
---
import Base from '../layouts/Base.astro';
---
<Base title="Page not found · Nightround" description="This page does not exist.">
  <main class="frame section">
    <h1>Page not found</h1>
    <p><a href="/">Back to Nightround</a></p>
  </main>
</Base>
```

- [ ] **Step 6: Add a built-output check for the fonts**

Append inside the `describe('built site', ...)` block of `apps/site/test/dist.test.ts`, and add `files` to its import from `./helpers.ts`:

```ts
  it('self-hosts the three fonts as woff2 and preloads only two', () => {
    const woff2 = files(distDir).filter((f) => f.endsWith('.woff2'));
    expect(woff2.length).toBe(3);
    const preloads = indexHtml().match(/<link[^>]+rel="preload"[^>]+as="font"[^>]*>/g) ?? [];
    expect(preloads.length).toBe(2);
    expect(indexHtml()).not.toMatch(/fonts\.(googleapis|gstatic)\.com|fontsource\.org/);
  });
```

If Astro writes the preload attributes in another order (`as="font"` before `rel`), make the regex order-free: `/<link(?=[^>]*rel="preload")(?=[^>]*as="font")[^>]*>/g`.

- [ ] **Step 7: Build and run the tests**

Run: `npm run build -w @nightround/site && npx vitest run apps/site/test`
Expected: PASS (19 contrast pairs, 3 built-site tests).

- [ ] **Step 8: Commit**

```bash
git add apps/site package-lock.json
git commit -m "feat(site): visual tokens, self-hosted fonts and the page layout

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Links and figures, each tied to its source

**Files:**
- Create: `apps/site/src/data/links.ts`, `apps/site/src/data/figures.ts`
- Test: `apps/site/test/figures.test.ts`

**Interfaces:**
- Consumes: the evidence files listed in `CLAIMS` below.
- Produces:
  - `links.ts`: `REPO: string`, `blob(path: string): string`, `LINKS: { repo; installLink; judges; privacy; licence; devpost; video; fdaLetter: string; marketplace: string | null }`, `ALLOWED_HOSTS: readonly string[]`.
  - `figures.ts`: `BLIND`, `TARGET`, `DEV2`, `LATENCY`, `NIGHT_ROUND`, `STORE`, `PRIVACY` constants; `interface Source { label: string; path: string }`; `interface Figure { id: string; label: string; value: string; marked: string; detail: string; sources: Source[] }`; `FIGURES: readonly Figure[]`; `CLAIMS: readonly { path: string; text: string }[]`; `DEMO_NOTE: string`; `SYNTHETIC_NOTE: string`; `NIGHT_ROUND_SOURCE: Source`.

- [ ] **Step 1: Write the failing test**

Create `apps/site/test/figures.test.ts`:

```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BLIND,
  CLAIMS,
  DEMO_NOTE,
  DEV2,
  FIGURES,
  LATENCY,
  NIGHT_ROUND,
  PRIVACY,
  STORE,
  TARGET,
} from '../src/data/figures.ts';
import { ALLOWED_HOSTS, LINKS } from '../src/data/links.ts';

const repoFile = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
const numbers = (text: string) => text.match(/\d+(?:\.\d+)?/g) ?? [];

describe('figures', () => {
  it.each(CLAIMS.map((c) => [c.path, c.text]))('%s contains "%s"', (path, text) => {
    expect(repoFile(path)).toContain(text);
  });

  it('types no number by hand: every number on a figure comes from a checked constant', () => {
    const allowed = new Set(
      [BLIND, TARGET, DEV2, LATENCY, NIGHT_ROUND, STORE, PRIVACY].flatMap((group) =>
        Object.values(group).flatMap((v) => numbers(String(v))),
      ),
    );
    for (const f of FIGURES) {
      for (const n of numbers(`${f.value} ${f.detail}`)) expect(allowed, `${f.id}: ${n}`).toContain(n);
    }
    for (const n of numbers(DEMO_NOTE)) expect(allowed, `demo note: ${n}`).toContain(n);
  });

  it('marks a part of each figure that is really in it', () => {
    for (const f of FIGURES) expect(f.value).toContain(f.marked);
  });

  it('links every figure to a file in the repo', () => {
    for (const f of FIGURES) {
      expect(f.sources.length).toBeGreaterThan(0);
      for (const s of f.sources) expect(() => repoFile(s.path)).not.toThrow();
    }
  });

  it('says the demo note in the spec words, from the constants', () => {
    expect(DEMO_NOTE).toBe(
      `Rules only, no LLM. On the blind set, rules alone found ${BLIND.rulesRecall} of complaints; with Forge LLM in Jira, ${BLIND.llmRecall}. Synthetic data.`,
    );
  });
});

describe('links', () => {
  it('points only at allowed hosts', () => {
    for (const url of Object.values(LINKS)) {
      if (url === null) continue;
      expect(ALLOWED_HOSTS).toContain(new URL(url).host);
    }
  });

  it('keeps the Marketplace button off until the listing is approved', () => {
    expect(LINKS.marketplace).toBeNull();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run apps/site/test/figures.test.ts`
Expected: FAIL, cannot resolve `../src/data/figures.ts`.

- [ ] **Step 3: Implement**

`apps/site/src/data/links.ts`:

```ts
/** Every outside link on the page. Test: test/figures.test.ts and the built-site host check. */
export const REPO = 'https://github.com/duongnq2798/nightround';

export const blob = (path: string): string => `${REPO}/blob/main/${path}`;

export const LINKS = {
  repo: REPO,
  installLink: `${REPO}/issues/new?title=Installation%20link&labels=question`,
  judges: blob('docs/judges.md'),
  privacy: blob('docs/privacy.md'),
  licence: blob('LICENSE'),
  devpost: 'https://devpost.com/software/nightround',
  video: 'https://youtu.be/ZVhrakYph78',
  fdaLetter:
    'https://www.fda.gov/inspections-compliance-enforcement-and-criminal-investigations/warning-letters/beta-bionics-inc-717927-01282026',
  /** Set to the listing URL once Atlassian approves it; the Install section switches by itself. */
  marketplace: null as string | null,
};

export const ALLOWED_HOSTS: readonly string[] = [
  'github.com',
  'devpost.com',
  'youtu.be',
  'www.fda.gov',
  'marketplace.atlassian.com',
  'nightround.vercel.app',
];
```

`apps/site/src/data/figures.ts`:

```ts
// Every figure on the page. Each constant is checked against its evidence file in
// test/figures.test.ts, so no number on the page is typed by hand.

export const BLIND = {
  llmRecall: '100%',
  llmFalseAlarm: '16.7%',
  rulesRecall: '66.7%',
  rulesFalseAlarm: '25.0%',
  tickets: '30',
} as const;
export const TARGET = { recall: '90%', falseAlarm: '20%' } as const;
export const DEV2 = { llmFalseAlarm: '31.3%' } as const;
export const LATENCY = { p95: '5.2 s' } as const;
export const NIGHT_ROUND = { reviewed: 412, missed: 7, harmHeld: 4 } as const;
export const STORE = { quoteMax: 300 } as const;
export const PRIVACY = { reportDays: 7 } as const;

const BLIND_RUN = 'docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t13-measure-blind.txt';
const DEV2_RUN = 'docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/t10-measure-dev2.txt';
const DEV2_WHY = 'docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/t10-dev2-analysis.txt';
const S7 = 'docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md';
const NIGHT = 'docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/t10-night-round.txt';

export interface Source {
  label: string;
  path: string;
}

export interface Figure {
  id: string;
  label: string;
  value: string;
  /** The one part of `value` that matters, drawn with the mark. */
  marked: string;
  detail: string;
  sources: Source[];
}

export const FIGURES: readonly Figure[] = [
  {
    id: 'llm-blind',
    label: 'Rules plus Forge LLM, blind set',
    value: `Recall ${BLIND.llmRecall} · false alarm ${BLIND.llmFalseAlarm}`,
    marked: `Recall ${BLIND.llmRecall}`,
    detail: `Target met: recall at least ${TARGET.recall}, false alarm at most ${TARGET.falseAlarm}. One run of ${BLIND.tickets} synthetic tickets.`,
    sources: [{ label: 'Run record', path: BLIND_RUN }],
  },
  {
    id: 'rules-blind',
    label: 'Rules only, blind set',
    value: `Recall ${BLIND.rulesRecall} · false alarm ${BLIND.rulesFalseAlarm}`,
    marked: `Recall ${BLIND.rulesRecall}`,
    detail:
      'Target not met. That is why triage in Jira always calls Forge LLM; the rules alone serve bulk scans.',
    sources: [{ label: 'Run record', path: BLIND_RUN }],
  },
  {
    id: 'llm-dev2',
    label: 'Rules plus Forge LLM, second dev set',
    value: `False alarm ${DEV2.llmFalseAlarm}`,
    marked: `False alarm ${DEV2.llmFalseAlarm}`,
    detail:
      'Two of the five false alarms are the harm floor: a request that mentions harm stays with a person, by design. The other three are single cases, and no rule was tuned to them.',
    sources: [
      { label: 'Run record', path: DEV2_RUN },
      { label: 'Why', path: DEV2_WHY },
    ],
  },
  {
    id: 'latency',
    label: 'Forge LLM latency per request',
    value: `p95 ${LATENCY.p95}`,
    marked: `p95 ${LATENCY.p95}`,
    detail: 'Measured in the async consumer that triage uses; neither run made an API error.',
    sources: [{ label: 'Spike record', path: S7 }],
  },
];

export const NIGHT_ROUND_SOURCE: Source = { label: 'Run record', path: NIGHT };

export const CLAIMS: readonly { path: string; text: string }[] = [
  { path: BLIND_RUN, text: `recall ${BLIND.llmRecall}, harm recall` },
  { path: BLIND_RUN, text: `false alarm rate ${BLIND.llmFalseAlarm}` },
  { path: BLIND_RUN, text: `${BLIND.tickets} tickets (18 complaints)` },
  { path: BLIND_RUN, text: `recall ${BLIND.rulesRecall} (12/18)` },
  { path: BLIND_RUN, text: `false alarm rate ${BLIND.rulesFalseAlarm} (3/12)` },
  { path: BLIND_RUN, text: `recall >= ${TARGET.recall} and false alarm rate <= ${TARGET.falseAlarm}` },
  { path: DEV2_RUN, text: `false alarm rate ${DEV2.llmFalseAlarm}` },
  { path: DEV2_WHY, text: 'The harm floor (2 of 5)' },
  { path: S7, text: `run2 p95 was ${LATENCY.p95}` },
  {
    path: NIGHT,
    text: `${NIGHT_ROUND.reviewed} closed requests reviewed -> ${NIGHT_ROUND.missed} possible missed complaints, ${NIGHT_ROUND.harmHeld} harm mentions held for a person`,
  },
  { path: 'packages/screening/src/evidence.ts', text: `const MAX_QUOTE = ${STORE.quoteMax};` },
  { path: 'docs/privacy.md', text: `Once every ${PRIVACY.reportDays} days` },
];

export const DEMO_NOTE = `Rules only, no LLM. On the blind set, rules alone found ${BLIND.rulesRecall} of complaints; with Forge LLM in Jira, ${BLIND.llmRecall}. Synthetic data.`;

export const SYNTHETIC_NOTE = 'Every set is synthetic; none is a real support ticket.';
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run apps/site/test/figures.test.ts`
Expected: PASS. If a `CLAIMS` line fails, open that evidence file and correct the constant or the claim text to what the file says; never edit an evidence file.

- [ ] **Step 5: Commit**

```bash
git add apps/site/src/data apps/site/test/figures.test.ts
git commit -m "feat(site): links and figures, each checked against its evidence file

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The four demo samples, picked by a script

**Files:**
- Create: `apps/site/scripts/pick-samples.ts`, `apps/site/src/demo/samples.json` (generated, committed)
- Modify: `apps/site/package.json` (add the `samples` script)
- Test: `apps/site/test/samples.test.ts`

**Interfaces:**
- Consumes: `screenRules` from `@nightround/screening`; `apps/forge/fixtures/corvane/hand-written.json` (array of `{ seedId, role, note, daysAgo, summary, description, comments }`).
- Produces: `interface FixtureTicket { seedId: string; role: string; summary: string; description: string }`, `interface Sample { seedId: string; label: string; caption: string; summary: string; description: string }`, `pickSamples(fixture: readonly FixtureTicket[]): Sample[]`, constants `HOWTO_SUMMARY`, `ROUTINE_SUMMARY`; file `src/demo/samples.json` (a `Sample[]`).

- [ ] **Step 1: Write the failing test**

Create `apps/site/test/samples.test.ts`:

```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import fixture from '../../forge/fixtures/corvane/hand-written.json' with { type: 'json' };
import { pickSamples } from '../scripts/pick-samples.ts';

const committed = JSON.parse(
  readFileSync(new URL('../src/demo/samples.json', import.meta.url), 'utf8'),
) as unknown;

describe('pickSamples', () => {
  it('matches the committed samples.json (run `npm run samples -w @nightround/site` after a rules change)', () => {
    expect(pickSamples(fixture)).toEqual(committed);
  });

  it('picks the main demo, the how-to complaint, the refund request and the first unsure hidden complaint', () => {
    expect(pickSamples(fixture).map((s) => s.seedId)).toEqual([
      'corv-o-01',
      'corv-h-02',
      'corv-w-02',
      'corv-h-01',
    ]);
  });

  it('takes every sample verbatim from the fixture', () => {
    for (const sample of pickSamples(fixture)) {
      const ticket = fixture.find((t) => t.seedId === sample.seedId);
      expect(ticket?.summary).toBe(sample.summary);
      expect(ticket?.description).toBe(sample.description);
    }
  });

  it('falls back to the first trap when every hidden complaint scores likely', () => {
    const likelyOnly = fixture.filter(
      (t) => t.role !== 'hidden-complaint' || ['corv-h-02', 'corv-h-03'].includes(t.seedId),
    );
    const fourth = pickSamples(likelyOnly)[3];
    expect(fourth?.seedId).toBe('corv-t-01');
    expect(fourth?.label).toBe('Trap');
  });

  it('fails loudly when the fixture loses the main demo', () => {
    expect(() => pickSamples(fixture.filter((t) => t.role !== 'main-demo'))).toThrow(/main-demo/);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run apps/site/test/samples.test.ts`
Expected: FAIL, cannot resolve `../scripts/pick-samples.ts`.

- [ ] **Step 3: Implement**

`apps/site/scripts/pick-samples.ts`:

```ts
// Picks the demo's four samples from the public Corvane fixture, by the spec's rule, and writes
// src/demo/samples.json. Usage: npm run samples -w @nightround/site (after `npm run build`, so
// @nightround/screening resolves). test/samples.test.ts pins the result.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { screenRules } from '@nightround/screening';
import fixture from '../../forge/fixtures/corvane/hand-written.json' with { type: 'json' };

export interface FixtureTicket {
  seedId: string;
  role: string;
  summary: string;
  description: string;
}

export interface Sample {
  seedId: string;
  label: string;
  caption: string;
  summary: string;
  description: string;
}

export const HOWTO_SUMMARY = 'How do I make the Tidal alarm quieter at night?';
export const ROUTINE_SUMMARY = 'Charged for a box I cancelled';

const rulesVerdict = (t: FixtureTicket) =>
  screenRules([
    { source: 'summary', text: t.summary },
    { source: 'description', text: t.description },
  ]).verdict;

const toSample = (t: FixtureTicket, label: string, caption: string): Sample => ({
  seedId: t.seedId,
  label,
  caption,
  summary: t.summary,
  description: t.description,
});

export function pickSamples(tickets: readonly FixtureTicket[]): Sample[] {
  const find = (what: string, test: (t: FixtureTicket) => boolean): FixtureTicket => {
    const ticket = tickets.find(test);
    if (!ticket) throw new Error(`the fixture has no ${what}`);
    return ticket;
  };
  const main = find('main-demo ticket', (t) => t.role === 'main-demo');
  const howTo = find(
    `hidden complaint "${HOWTO_SUMMARY}"`,
    (t) => t.role === 'hidden-complaint' && t.summary === HOWTO_SUMMARY,
  );
  const routine = find(
    `routine request "${ROUTINE_SUMMARY}"`,
    (t) => t.role === 'routine' && t.summary === ROUTINE_SUMMARY,
  );
  const unsure = tickets.find((t) => t.role === 'hidden-complaint' && rulesVerdict(t) !== 'likely');
  const fourth = unsure
    ? toSample(unsure, 'Rules unsure', 'A hidden complaint the rules alone rate below likely.')
    : toSample(
        find('trap ticket', (t) => t.role === 'trap'),
        'Trap',
        'A trap: device words, but no complaint.',
      );
  return [
    toSample(main, 'Demo complaint', 'The demo complaint, with its device label.'),
    toSample(howTo, 'How-to question', 'A complaint phrased as a how-to question.'),
    toSample(routine, 'Routine request', 'A routine billing request.'),
    fourth,
  ];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = fileURLToPath(new URL('../src/demo/samples.json', import.meta.url));
  writeFileSync(out, `${JSON.stringify(pickSamples(fixture), null, 2)}\n`);
  console.log(`pick-samples: wrote ${out}`);
}
```

Add to `apps/site/package.json` scripts:

```json
"samples": "node scripts/pick-samples.ts",
```

- [ ] **Step 4: Generate the file and run the test**

Run: `npx tsc -b && npm run samples -w @nightround/site`
Expected: `pick-samples: wrote .../apps/site/src/demo/samples.json`.

Run: `npx vitest run apps/site/test/samples.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/site/scripts/pick-samples.ts apps/site/src/demo/samples.json apps/site/test/samples.test.ts apps/site/package.json
git commit -m "feat(site): pick the four demo samples from the Corvane fixture by rule

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: The demo adapter (engine output to view model)

**Files:**
- Create: `apps/site/src/demo/adapter.ts`
- Test: `apps/site/test/adapter.test.ts`

**Interfaces:**
- Consumes: `screenRules`, `normalizeSegments`, `evidenceFromMatches` (tests only), `sentenceBounds`, `HOW_TO_RE`, types `RuleResult`, `TextSegment`, `Match` from `@nightround/screening`; `extractDeviceIdentifiers` from `@nightround/udi`.
- Produces (all exported from `src/demo/adapter.ts`):

```ts
export const MAX_INPUT = 4000;
export const MAX_EVIDENCE = 3;
export type Verdict = RuleResult['verdict'];
export interface DemoInput { summary?: string; description: string }
export interface Run { text: string; negated: boolean; howTo: boolean }
export type Block =
  | { kind: 'text'; runs: Run[] }
  | { kind: 'evidence'; tone: 'solid' | 'hollow'; harm: boolean; runs: Run[] };
export interface SegmentView { source: 'summary' | 'description'; blocks: Block[] }
export type BadgeKind = 'categories' | 'harm' | 'howto' | 'device';
export interface Badge { kind: BadgeKind; text: string }
export interface DemoView {
  verdict: Verdict;
  verdictLabel: string;
  segments: SegmentView[];
  badges: Badge[];
  /** The quotes evidenceFromMatches would store, in its order. */
  evidence: string[];
  announcement: string;
}
export function clipInput(text: string, max?: number): string;
export function toView(input: DemoInput): DemoView;
```

- [ ] **Step 1: Write the failing test**

Create `apps/site/test/adapter.test.ts`:

```ts
import { evidenceFromMatches, screenRules } from '@nightround/screening';
import { describe, expect, it } from 'vitest';
import { type Block, clipInput, type DemoView, MAX_INPUT, toView } from '../src/demo/adapter.ts';
import samples from '../src/demo/samples.json' with { type: 'json' };

const textOf = (view: DemoView) =>
  view.segments.map((s) => s.blocks.flatMap((b) => b.runs.map((r) => r.text)).join(''));
const marked = (view: DemoView) =>
  view.segments.flatMap((s) =>
    s.blocks
      .filter((b): b is Extract<Block, { kind: 'evidence' }> => b.kind === 'evidence')
      .map((b) => b.runs.map((r) => r.text).join('')),
  );
const rawOf = (summary: string | undefined, description: string) => [
  ...(summary ? [{ source: 'summary', text: summary }] : []),
  { source: 'description', text: description },
];
const sample = (seedId: string) => {
  const s = samples.find((x) => x.seedId === seedId);
  if (!s) throw new Error(`no sample ${seedId}`);
  return s;
};

describe('toView on the samples', () => {
  it.each(samples.map((s) => [s.seedId, s]))('%s matches the engine', (_id, s) => {
    const view = toView({ summary: s.summary, description: s.description });
    const raw = rawOf(s.summary, s.description);
    const engine = screenRules(raw);
    expect(view.verdict).toBe(engine.verdict);
    expect(view.evidence).toEqual(evidenceFromMatches(engine.matches, raw).map((e) => e.quote));
    // Every quote of 300 characters or fewer is exactly one marked span.
    for (const quote of view.evidence.filter((q) => q.length < 300)) {
      expect(marked(view)).toContain(quote);
    }
  });

  it('reads the main demo as a likely complaint with harm and its device label', () => {
    const s = sample('corv-o-01');
    const view = toView({ summary: s.summary, description: s.description });
    expect(view.verdictLabel).toBe('Complaint likely');
    expect(view.badges).toContainEqual({ kind: 'harm', text: 'Harm signal' });
    expect(view.badges).toContainEqual({
      kind: 'device',
      text: 'GS1 DI 09520000123451 · lot 2406A · expires 2027-06-30',
    });
    expect(view.announcement).toMatch(
      /^Likely complaint\. Categories: reliability, performance\. Harm signal\. \d evidence sentences?\.$/,
    );
  });

  it('flags the how-to phrasing of the hidden complaint', () => {
    const s = sample('corv-h-02');
    const view = toView({ summary: s.summary, description: s.description });
    expect(view.badges).toContainEqual({ kind: 'howto', text: 'Phrased as a how-to question' });
    const runs = view.segments.flatMap((seg) => seg.blocks.flatMap((b) => b.runs));
    expect(runs.some((r) => r.howTo && /^how do i/i.test(r.text))).toBe(true);
  });

  it('marks nothing on the routine request', () => {
    const s = sample('corv-w-02');
    const view = toView({ summary: s.summary, description: s.description });
    expect(view.verdictLabel).toBe('Complaint unlikely');
    expect(marked(view)).toEqual([]);
    expect(view.announcement).toBe('Unlikely to be a complaint. No evidence sentences.');
  });

  it('draws the unsure sample with hollow marks', () => {
    const s = sample('corv-h-01');
    const view = toView({ summary: s.summary, description: s.description });
    expect(view.verdict).toBe('possible');
    const evidence = view.segments.flatMap((seg) => seg.blocks.filter((b) => b.kind === 'evidence'));
    expect(evidence.length).toBeGreaterThan(0);
    for (const b of evidence) if (b.kind === 'evidence' && !b.harm) expect(b.tone).toBe('hollow');
  });
});

describe('toView edge cases', () => {
  it('handles the empty input', () => {
    const view = toView({ description: '' });
    expect(view.verdict).toBe('unlikely');
    expect(view.segments).toEqual([]);
    expect(view.badges).toEqual([]);
    expect(view.evidence).toEqual([]);
    expect(view.announcement).toBe('Unlikely to be a complaint. No evidence sentences.');
  });

  it('shows a negated mention struck through, not as evidence', () => {
    const view = toView({ description: 'No leak, but the occlusion alarm went off twice.' });
    const runs = view.segments.flatMap((s) => s.blocks.flatMap((b) => b.runs));
    expect(runs).toContainEqual({ text: 'leak', negated: true, howTo: false });
    expect(view.verdict).toBe('possible');
  });

  it('clips at 4,000 characters, keeps every character it shows, and caps evidence at three', () => {
    const long = 'The occlusion alarm went off again. '.repeat(150);
    const view = toView({ description: long });
    expect(textOf(view).join('').length).toBeLessThanOrEqual(MAX_INPUT);
    expect(view.evidence.length).toBeLessThanOrEqual(3);
  });

  it('never loses or reorders text (runs concatenate to the normalized segment)', () => {
    const view = toView({
      summary: '  Pump  stopped ',
      description: 'Line one.\r\n\r\n\r\nThe cartridge leaked!  Twice?',
    });
    expect(textOf(view)).toEqual(['Pump stopped', 'Line one.\n\nThe cartridge leaked! Twice?']);
  });

  // Review Focus 4: messy input still marks the words the engine quotes.
  it('messy input: CRLF, curly quotes and an emoji at the edge', () => {
    const body = 'Hi,\r\nThe pump’s “occlusion alarm” went off twice.\r\nThanks';
    const padded = `${body}${'x'.repeat(MAX_INPUT - body.length - 1)}😀`;
    expect(padded.length).toBe(MAX_INPUT + 1);
    expect(clipInput(padded).length).toBe(MAX_INPUT - 1); // the high surrogate is dropped
    const view = toView({ description: padded });
    const raw = rawOf(undefined, clipInput(padded));
    const quotes = evidenceFromMatches(screenRules(raw).matches, raw).map((e) => e.quote);
    expect(quotes.length).toBeGreaterThan(0);
    for (const q of quotes) expect(marked(view)).toContain(q);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run apps/site/test/adapter.test.ts`
Expected: FAIL, cannot resolve `../src/demo/adapter.ts`.

- [ ] **Step 3: Implement**

`apps/site/src/demo/adapter.ts`:

```ts
// Engine output to view model. Pure: nothing in the view is computed outside this file.
// Marks are placed by match offsets on normalizeSegments() text, never by searching again.
import {
  HOW_TO_RE,
  type Match,
  normalizeSegments,
  type RuleResult,
  screenRules,
  sentenceBounds,
  type TextSegment,
} from '@nightround/screening';
import { extractDeviceIdentifiers } from '@nightround/udi';

export const MAX_INPUT = 4000;
export const MAX_EVIDENCE = 3;

export type Verdict = RuleResult['verdict'];

export interface DemoInput {
  summary?: string;
  description: string;
}

export interface Run {
  text: string;
  negated: boolean;
  howTo: boolean;
}

export type Block =
  | { kind: 'text'; runs: Run[] }
  | { kind: 'evidence'; tone: 'solid' | 'hollow'; harm: boolean; runs: Run[] };

export interface SegmentView {
  source: 'summary' | 'description';
  blocks: Block[];
}

export type BadgeKind = 'categories' | 'harm' | 'howto' | 'device';

export interface Badge {
  kind: BadgeKind;
  text: string;
}

export interface DemoView {
  verdict: Verdict;
  verdictLabel: string;
  segments: SegmentView[];
  badges: Badge[];
  /** The quotes evidenceFromMatches would store, in its order. */
  evidence: string[];
  announcement: string;
}

interface Range {
  start: number;
  end: number;
}

interface Sentence extends Range {
  source: string;
  quote: string;
  harm: boolean;
}

interface Flag extends Range {
  flag: 'negated' | 'howTo';
}

const VERDICT_LABEL: Record<Verdict, string> = {
  likely: 'Complaint likely',
  possible: 'Complaint possible',
  unlikely: 'Complaint unlikely',
};

const VERDICT_SENTENCE: Record<Verdict, string> = {
  likely: 'Likely complaint',
  possible: 'Possible complaint',
  unlikely: 'Unlikely to be a complaint',
};

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** Clips to `max` UTF-16 units without leaving a lone high surrogate at the end. */
export function clipInput(text: string, max = MAX_INPUT): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

/** The sentences evidenceFromMatches quotes, in its order: harm first, deduplicated, at most three. */
function evidenceSentences(matches: Match[], segments: TextSegment[]): Sentence[] {
  const counted = matches
    .filter((m) => !m.negated)
    .sort((a, b) => Number(b.kind === 'harm') - Number(a.kind === 'harm'));
  const picked: Sentence[] = [];
  for (const m of counted) {
    if (picked.length === MAX_EVIDENCE) break;
    const segment = segments.find((s) => s.source === m.source);
    if (!segment) continue;
    const b = sentenceBounds(segment.text, m.start, m.end);
    if (b.end <= b.start) continue;
    const quote = segment.text.slice(b.start, b.end);
    if (picked.some((p) => p.quote === quote)) continue;
    picked.push({ ...b, source: m.source, quote, harm: false });
  }
  for (const p of picked) {
    p.harm = counted.some(
      (m) => m.kind === 'harm' && m.source === p.source && m.start >= p.start && m.end <= p.end,
    );
  }
  return picked;
}

/** Merges overlapping sentences of one source for display (a match that spans a line break). */
function displayRanges(sentences: Sentence[]): Sentence[] {
  const sorted = [...sentences].sort((a, b) => a.start - b.start);
  const out: Sentence[] = [];
  for (const s of sorted) {
    const last = out.at(-1);
    if (last && s.start < last.end) {
      last.end = Math.max(last.end, s.end);
      last.harm = last.harm || s.harm;
    } else {
      out.push({ ...s });
    }
  }
  return out;
}

function buildBlocks(
  text: string,
  sentences: Sentence[],
  flags: Flag[],
  tone: 'solid' | 'hollow',
): Block[] {
  const clamp = (n: number) => Math.min(Math.max(n, 0), text.length);
  const cuts = new Set([0, text.length]);
  for (const r of [...sentences, ...flags]) {
    cuts.add(clamp(r.start));
    cuts.add(clamp(r.end));
  }
  const points = [...cuts].sort((a, b) => a - b);
  const blocks: Block[] = [];
  let lastOwner: Sentence | null | undefined;
  for (let i = 0; i + 1 < points.length; i++) {
    const start = points[i] as number;
    const end = points[i + 1] as number;
    if (end <= start) continue;
    const inside = (r: Range) => r.start <= start && end <= r.end;
    const owner = sentences.find(inside) ?? null;
    const run: Run = {
      text: text.slice(start, end),
      negated: flags.some((f) => f.flag === 'negated' && inside(f)),
      howTo: flags.some((f) => f.flag === 'howTo' && inside(f)),
    };
    let block = blocks.at(-1);
    if (!block || owner !== lastOwner) {
      block = owner
        ? { kind: 'evidence', tone: owner.harm ? 'solid' : tone, harm: owner.harm, runs: [] }
        : { kind: 'text', runs: [] };
      blocks.push(block);
      lastOwner = owner;
    }
    const prev = block.runs.at(-1);
    if (prev && prev.negated === run.negated && prev.howTo === run.howTo) prev.text += run.text;
    else block.runs.push(run);
  }
  return blocks;
}

function deviceBadge(segments: TextSegment[]): Badge | null {
  const ids = extractDeviceIdentifiers(segments.map((s) => s.text).join('\n'));
  const udi = ids.udis.find((u) => u.valid);
  const parts = [
    udi ? `${udi.issuer} DI ${udi.di}` : '',
    ...ids.lots.map((lot) => `lot ${lot}`),
    udi?.expiry ? `expires ${udi.expiry}` : '',
  ].filter((p) => p.length > 0);
  return parts.length > 0 ? { kind: 'device', text: parts.join(' · ') } : null;
}

function announce(result: RuleResult, evidenceCount: number): string {
  const parts = [`${VERDICT_SENTENCE[result.verdict]}.`];
  if (result.categories.length > 0) parts.push(`Categories: ${result.categories.join(', ')}.`);
  if (result.harmSignal) parts.push('Harm signal.');
  if (result.howTo) parts.push('Phrased as a how-to question.');
  parts.push(
    evidenceCount === 0
      ? 'No evidence sentences.'
      : `${evidenceCount} evidence sentence${evidenceCount === 1 ? '' : 's'}.`,
  );
  return parts.join(' ');
}

export function toView(input: DemoInput): DemoView {
  const raw: TextSegment[] = [];
  if (input.summary !== undefined) raw.push({ source: 'summary', text: clipInput(input.summary) });
  raw.push({ source: 'description', text: clipInput(input.description) });

  const result = screenRules(raw);
  const segments = normalizeSegments(raw); // the text the match offsets index
  const sentences = evidenceSentences(result.matches, segments);
  const tone = result.verdict === 'likely' ? 'solid' : 'hollow';

  const views: SegmentView[] = segments.map((segment) => {
    const flags: Flag[] = result.matches
      .filter((m) => m.negated && m.source === segment.source)
      .map((m) => ({ start: m.start, end: m.end, flag: 'negated' as const }));
    if (result.howTo) {
      const howTo = HOW_TO_RE.exec(segment.text);
      if (howTo) flags.push({ start: howTo.index, end: howTo.index + howTo[0].length, flag: 'howTo' });
    }
    const mine = displayRanges(sentences.filter((s) => s.source === segment.source));
    return {
      source: segment.source === 'summary' ? 'summary' : 'description',
      blocks: buildBlocks(segment.text, mine, flags, tone),
    };
  });

  const badges: Badge[] = [];
  if (result.categories.length > 0) {
    badges.push({
      kind: 'categories',
      text: `ISO 13485: ${result.categories.map(capital).join(', ')}`,
    });
  }
  if (result.harmSignal) badges.push({ kind: 'harm', text: 'Harm signal' });
  if (result.howTo) badges.push({ kind: 'howto', text: 'Phrased as a how-to question' });
  const device = deviceBadge(segments);
  if (device) badges.push(device);

  const evidence = sentences.map((s) =>
    s.quote.length > 300 ? s.quote.slice(0, 300) : s.quote,
  );
  return {
    verdict: result.verdict,
    verdictLabel: VERDICT_LABEL[result.verdict],
    segments: views,
    badges,
    evidence,
    announcement: announce(result, sentences.length),
  };
}
```

`evidence` holds the full sentence for quotes up to 300 characters, which is what `evidenceFromMatches` stores; the sample test compares the two. A sentence over 300 characters is clipped differently by the engine (a window around the match); the test only compares quotes under 300, and the mark still covers the whole sentence.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run apps/site/test/adapter.test.ts`
Expected: PASS. If the sample-equality test fails on a sample whose sentence is longer than 300 characters, compare only `view.evidence.length` with the engine's quote count for that sample and keep the rest of the assertion.

- [ ] **Step 5: Commit**

```bash
git add apps/site/src/demo/adapter.ts apps/site/test/adapter.test.ts
git commit -m "feat(site): demo adapter from engine output to an offset-based view model

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Icons and the result renderer

**Files:**
- Create: `apps/site/src/icons.ts`, `apps/site/src/demo/render.ts`
- Test: `apps/site/test/render.test.ts`

**Interfaces:**
- Consumes: `DemoView`, `Block`, `Run`, `SegmentView` from Task 6.
- Produces: `ICONS: Record<'mark' | 'harm' | 'howto' | 'negated' | 'possible' | 'arrow', string>` (one set, 16 px, stroke 1.5); `esc(text: string): string`; `renderResult(view: DemoView): string`. The output carries `data-result-heading` (focus target), `.ledger` (sweep container) and `data-sweep` on each evidence mark.

- [ ] **Step 1: Write the failing test**

Create `apps/site/test/render.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { toView } from '../src/demo/adapter.ts';
import { esc, renderResult } from '../src/demo/render.ts';
import samples from '../src/demo/samples.json' with { type: 'json' };

describe('renderResult', () => {
  it('escapes every character that could open markup', () => {
    expect(esc(`<a href="x" onclick='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });

  // Review Focus 2: pasted HTML shows as text.
  it('renders pasted HTML as text', () => {
    const html = renderResult(toView({ description: '<img src=x onerror=alert(1)> the pump leaked' }));
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('gives each evidence block one swept mark, and a glyph and a word for every state', () => {
    const s = samples.find((x) => x.seedId === 'corv-o-01');
    if (!s) throw new Error('no main demo sample');
    const view = toView({ summary: s.summary, description: s.description });
    const html = renderResult(view);
    const blocks = view.segments.flatMap((seg) => seg.blocks.filter((b) => b.kind === 'evidence'));
    expect(html.match(/data-sweep/g)?.length).toBe(blocks.length);
    expect(html).toContain('data-result-heading');
    expect(html).toContain('class="ledger"');
    expect(html).toMatch(/tag--harm"><svg[^>]*>.*?<\/svg>Harm</);
  });

  it('labels a negated mention and a hollow mark in words', () => {
    const html = renderResult(toView({ description: 'No leak, but the occlusion alarm went off twice.' }));
    expect(html).toContain('<s class="neg">leak</s>');
    expect(html).toMatch(/tag--negated">.*?Negated</);
    expect(html).toMatch(/m--hollow" data-sweep>/);
    expect(html).toMatch(/tag--possible">.*?Possible</);
  });

  it('never prints undefined or null', () => {
    for (const s of samples) {
      const html = renderResult(toView({ summary: s.summary, description: s.description }));
      expect(html).not.toMatch(/undefined|null/);
    }
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run apps/site/test/render.test.ts`
Expected: FAIL, cannot resolve `../src/demo/render.ts`.

- [ ] **Step 3: Implement**

`apps/site/src/icons.ts`:

```ts
// One icon set: 16 px grid, 1.5 stroke, round caps. Decorative: every icon sits next to a word.
const svg = (body: string) =>
  `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = {
  mark: svg('<path d="M2 13h12"/><path d="M4 10.5 9.5 5l2.5 2.5L6.5 13"/>'),
  harm: svg('<path d="M8 2.5 14 13H2Z"/><path d="M8 6.5v3"/><path d="M8 11.5h.01"/>'),
  howto: svg(
    '<circle cx="8" cy="8" r="6"/><path d="M6.3 6.2a1.8 1.8 0 1 1 2.6 1.6c-.6.3-.9.7-.9 1.3"/><path d="M8 11.5h.01"/>',
  ),
  negated: svg('<circle cx="8" cy="8" r="6"/><path d="m4 12 8-8"/>'),
  possible: svg('<rect x="2.5" y="4.5" width="11" height="7" rx="1" stroke-dasharray="2 2"/>'),
  arrow: svg('<path d="M3 8h10"/><path d="m9 4 4 4-4 4"/>'),
} as const;
```

`apps/site/src/demo/render.ts`:

```ts
// View model to HTML. Pure and fully escaped: the island sets innerHTML from this string only.
import { ICONS } from '../icons.ts';
import type { Block, DemoView, Run, SegmentView } from './adapter.ts';

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const esc = (text: string): string => text.replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);

type TagKind = 'evidence' | 'harm' | 'possible' | 'negated' | 'howto';

const tag = (kind: TagKind, icon: string, word: string) =>
  `<span class="tag tag--${kind}">${icon}${esc(word)}</span>`;

function renderRun(run: Run): string {
  let html = esc(run.text);
  if (run.howTo) {
    html = `<span class="howto">${html}</span>${tag('howto', ICONS.howto, 'Phrased as a how-to question')}`;
  }
  if (run.negated) html = `<s class="neg">${html}</s>${tag('negated', ICONS.negated, 'Negated')}`;
  return html;
}

function renderBlock(block: Block): string {
  const inner = block.runs.map(renderRun).join('');
  if (block.kind === 'text') return inner;
  if (block.harm) {
    return `<mark class="m m--solid m--harm" data-sweep>${inner}</mark>${tag('harm', ICONS.harm, 'Harm')}`;
  }
  if (block.tone === 'hollow') {
    return `<mark class="m m--hollow" data-sweep>${inner}</mark>${tag('possible', ICONS.possible, 'Possible')}`;
  }
  return `<mark class="m m--solid" data-sweep>${inner}</mark>${tag('evidence', ICONS.mark, 'Evidence')}`;
}

const SOURCE_LABEL: Record<SegmentView['source'], string> = {
  summary: 'Summary',
  description: 'Description',
};

const renderSegment = (segment: SegmentView) =>
  `<div class="ledger__seg ledger__seg--${segment.source}"><p class="ledger__label">${SOURCE_LABEL[segment.source]}</p><p class="ledger__text">${segment.blocks.map(renderBlock).join('')}</p></div>`;

const BADGE_ICON: Record<string, string> = { harm: ICONS.harm, howto: ICONS.howto };

export function renderResult(view: DemoView): string {
  const badges = view.badges
    .map((b) => `<li class="badge badge--${b.kind}">${BADGE_ICON[b.kind] ?? ''}${esc(b.text)}</li>`)
    .join('');
  return [
    `<h3 class="result__verdict result__verdict--${view.verdict}" data-result-heading tabindex="-1">${esc(view.verdictLabel)}</h3>`,
    badges ? `<ul class="badges" aria-label="What the rules found">${badges}</ul>` : '',
    `<div class="ledger">${view.segments.map(renderSegment).join('')}</div>`,
  ].join('');
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run apps/site/test/render.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/site/src/icons.ts apps/site/src/demo/render.ts apps/site/test/render.test.ts
git commit -m "feat(site): one icon set and an escaped renderer for the demo result

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: The demo island, its loader and the hero

**Files:**
- Create: `apps/site/src/demo/loader.ts`, `apps/site/src/demo/island.ts`, `apps/site/src/demo/sweep.ts`, `apps/site/src/components/Demo.astro`, `apps/site/src/components/Hero.astro`
- Modify: `apps/site/src/pages/index.astro`
- Test: `apps/site/test/dist.test.ts` (budgets, no `node:`)

**Interfaces:**
- Consumes: `toView`, `MAX_INPUT`, `DemoInput` (Task 6); `renderResult` (Task 7); `samples.json` (Task 5); `DEMO_NOTE` (Task 4).
- Produces: `watch(root: HTMLElement): void` (loader.ts); `mount(root: HTMLElement, trigger?: HTMLElement): void` (island.ts, idempotent per root); `sweep(container: HTMLElement): Promise<void>`, `SWEEP_MS = 420`, `FADE_MS = 120` (sweep.ts). DOM contract inside `[data-demo]`: `button[data-sample="0..3"]` with `aria-pressed`, `textarea[data-input]`, `button[data-run]`, `[data-count]`, `[data-result]` (tabindex -1), `[data-live]` (polite live region), `template[data-error-template]` holding `[data-error-heading]` and `button[data-retry]`.

- [ ] **Step 1: Write the failing budget tests**

Append to `apps/site/test/dist.test.ts` (add `import { gzipSync } from 'node:zlib';`, `readFileSync` to the `node:fs` import and `dirname` to the `node:path` import):

```ts
const gz = (text: string | Buffer) => gzipSync(text).length;
const scripts = () => files(distDir).filter((f) => f.endsWith('.js'));

/** Static imports only (relative or root paths): `import(` (dynamic) is the island, loaded on intent. */
const staticImports = (code: string) =>
  [...code.matchAll(/(?:\bfrom\s*|\bimport\s*)["']((?:\.{1,2})?\/[^"']+\.js)["']/g)].map(
    (m) => m[1] as string,
  );
const resolveImport = (from: string, spec: string) =>
  spec.startsWith('/') ? join(distDir, spec) : join(dirname(from), spec);

function firstLoadBytes(): number {
  const html = indexHtml();
  let total = 0;
  const queue: string[] = [];
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    const code = m[1] ?? '';
    total += gz(code);
    for (const spec of staticImports(code)) queue.push(resolveImport(join(distDir, 'index.html'), spec));
  }
  queue.push(
    ...[...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((m) => join(distDir, m[1] as string)),
    ...[...html.matchAll(/<link[^>]*rel="modulepreload"[^>]*href="([^"]+)"/g)].map((m) =>
      join(distDir, m[1] as string),
    ),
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
  return total;
}

describe('JavaScript budgets', () => {
  it('ships no Node-only import in any script', () => {
    for (const file of scripts()) expect(readFileSync(file, 'utf8'), file).not.toContain('node:');
  });

  it('keeps first-load JavaScript within 1.5 kB gzip and never preloads the engine', () => {
    expect(firstLoadBytes()).toBeLessThanOrEqual(1536);
  });

  it('keeps all JavaScript of the build within 60 kB gzip', () => {
    const total = scripts().reduce((sum, f) => sum + gz(readFileSync(f)), 0);
    expect(total).toBeLessThanOrEqual(60 * 1024);
  });

  it('builds the island as its own chunk', () => {
    expect(scripts().some((f) => /[\\/]island\.[^\\/]+\.js$/.test(f))).toBe(true);
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm run build -w @nightround/site && npx vitest run apps/site/test/dist.test.ts`
Expected: FAIL on "builds the island as its own chunk" (no island yet).

- [ ] **Step 3: The sweep**

`apps/site/src/demo/sweep.ts`:

```ts
// The mark sweep: one absolutely positioned bar per line box of each mark, animated with
// transform (or, under reduced motion, opacity) only. When the bars finish, the mark's own
// background takes over and the bars are removed.
export const SWEEP_MS = 420;
export const FADE_MS = 120;
const EASE = 'cubic-bezier(0.2, 0, 0, 1)';

export function sweep(container: HTMLElement): Promise<void> {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const origin = container.getBoundingClientRect();
  const jobs: Promise<void>[] = [];
  for (const mark of container.querySelectorAll<HTMLElement>('[data-sweep]')) {
    const rects = [...mark.getClientRects()];
    const total = rects.reduce((sum, r) => sum + r.width, 0) || 1;
    const hollow = mark.classList.contains('m--hollow');
    mark.classList.add('m--pending');
    let delay = 0;
    const bars = rects.map((r) => {
      const bar = document.createElement('span');
      bar.className = hollow ? 'sweep sweep--hollow' : 'sweep';
      bar.setAttribute('aria-hidden', 'true');
      // CSSOM writes, not style attributes: allowed under the strict CSP.
      bar.style.left = `${r.left - origin.left}px`;
      bar.style.top = `${r.top - origin.top}px`;
      bar.style.width = `${r.width}px`;
      bar.style.height = `${r.height}px`;
      container.append(bar);
      const share = (r.width / total) * SWEEP_MS;
      const animation = reduce
        ? bar.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: FADE_MS,
            easing: 'linear',
            fill: 'backwards',
          })
        : bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
            duration: share,
            delay,
            easing: rects.length === 1 ? EASE : 'linear',
            fill: 'backwards',
          });
      delay += share;
      return { bar, animation };
    });
    jobs.push(
      Promise.all(bars.map((b) => b.animation.finished))
        .catch(() => undefined)
        .then(() => {
          mark.classList.remove('m--pending');
          for (const b of bars) b.bar.remove();
        }),
    );
  }
  return Promise.all(jobs).then(() => undefined);
}
```

- [ ] **Step 4: The island**

`apps/site/src/demo/island.ts`:

```ts
// DOM wiring for the demo. Loaded on intent by loader.ts; runs the engine in the browser only.
import { type DemoInput, MAX_INPUT, toView } from './adapter.ts';
import { renderResult } from './render.ts';
import samples from './samples.json';
import { sweep } from './sweep.ts';

interface Parts {
  root: HTMLElement;
  input: HTMLTextAreaElement;
  result: HTMLElement;
  live: HTMLElement;
  count: HTMLElement;
  errorTemplate: HTMLTemplateElement;
}

const mounted = new WeakMap<HTMLElement, Parts>();
const formatCount = (n: number) =>
  `${n.toLocaleString('en-US')} / ${MAX_INPUT.toLocaleString('en-US')}`;

function find<T extends Element>(root: HTMLElement, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`demo is missing ${selector}`);
  return el;
}

function announce(live: HTMLElement, text: string): void {
  live.textContent = '';
  requestAnimationFrame(() => {
    live.textContent = text;
  });
}

function showError(p: Parts, retry: () => void): void {
  p.result.replaceChildren(p.errorTemplate.content.cloneNode(true));
  p.result.querySelector('[data-retry]')?.addEventListener('click', retry, { once: true });
  p.result.querySelector<HTMLElement>('[data-error-heading]')?.focus();
  announce(p.live, 'Screening failed. Your text is kept. Try again.');
}

function run(p: Parts, input: DemoInput): void {
  let html: string;
  let announcement: string;
  try {
    const view = toView(input);
    html = renderResult(view);
    announcement = view.announcement;
  } catch {
    showError(p, () => run(p, input));
    return;
  }
  p.result.innerHTML = html;
  p.result.querySelector<HTMLElement>('[data-result-heading]')?.focus();
  announce(p.live, announcement);
  const ledger = p.result.querySelector<HTMLElement>('.ledger');
  if (ledger) void sweep(ledger);
}

function press(p: Parts, pressed: Element | null): void {
  for (const b of p.root.querySelectorAll('[data-sample]')) {
    b.setAttribute('aria-pressed', String(b === pressed));
  }
}

function act(p: Parts, button: HTMLElement): void {
  if (button.dataset.sample !== undefined) {
    const sample = samples[Number(button.dataset.sample)];
    if (!sample) return;
    press(p, button);
    run(p, { summary: sample.summary, description: sample.description });
    return;
  }
  if (button.hasAttribute('data-run')) {
    const text = p.input.value;
    if (text.trim().length === 0) {
      p.result.innerHTML = '<p class="demo__hint">Paste a message first, or pick a sample.</p>';
      p.input.focus();
      return;
    }
    press(p, null);
    run(p, { description: text });
  }
}

function wire(root: HTMLElement): Parts {
  const p: Parts = {
    root,
    input: find(root, '[data-input]'),
    result: find(root, '[data-result]'),
    live: find(root, '[data-live]'),
    count: find(root, '[data-count]'),
    errorTemplate: find(root, '[data-error-template]'),
  };
  root.addEventListener('click', (event) => {
    const button = (event.target as Element | null)?.closest<HTMLElement>(
      'button[data-sample], button[data-run]',
    );
    if (button) act(p, button);
  });
  p.input.addEventListener('input', () => {
    p.count.textContent = formatCount(p.input.value.length);
  });
  p.input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      const runButton = root.querySelector<HTMLElement>('[data-run]');
      if (runButton) act(p, runButton);
    }
  });
  p.count.textContent = formatCount(p.input.value.length);
  return p;
}

export function mount(root: HTMLElement, trigger?: HTMLElement): void {
  let p = mounted.get(root);
  if (!p) {
    p = wire(root);
    mounted.set(root, p);
  }
  if (trigger) act(p, trigger);
}
```

- [ ] **Step 5: The loader**

`apps/site/src/demo/loader.ts`:

```ts
// The only script on first load. It imports the engine island on the first sign of intent inside
// the demo (pointer, focus or a click), or when the demo is in view after the first real scroll.
// A click that arrives before the island is replayed once it has loaded.
type Island = typeof import('./island.ts');

function showLoadError(root: HTMLElement, retry: () => void): void {
  const result = root.querySelector<HTMLElement>('[data-result]');
  const template = root.querySelector<HTMLTemplateElement>('[data-error-template]');
  if (!result || !template) return;
  result.replaceChildren(template.content.cloneNode(true));
  result.querySelector('[data-retry]')?.addEventListener('click', retry, { once: true });
  result.querySelector<HTMLElement>('[data-error-heading]')?.focus();
}

export function watch(root: HTMLElement): void {
  const controller = new AbortController();
  const { signal } = controller;
  let loading: Promise<Island> | null = null;

  const start = (trigger?: HTMLElement) => {
    loading ??= import('./island.ts');
    loading.then(
      (island) => {
        controller.abort();
        island.mount(root, trigger);
      },
      () => {
        loading = null;
        showLoadError(root, () => start(trigger));
      },
    );
  };

  root.addEventListener('pointerover', () => start(), { once: true, signal });
  root.addEventListener('focusin', () => start(), { once: true, signal });
  root.addEventListener(
    'click',
    (event) => {
      const button = (event.target as Element | null)?.closest<HTMLElement>(
        'button[data-sample], button[data-run]',
      );
      if (button) start(button);
    },
    { signal },
  );
  window.addEventListener(
    'scroll',
    () => {
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          start();
        }
      });
      observer.observe(root);
    },
    { once: true, passive: true, signal },
  );
}
```

If Vite does not resolve `import('./island.ts')` with the `.ts` extension, write `import('./island')` in both the `type Island` line and the call; nothing else changes.

- [ ] **Step 6: The Demo and Hero components**

`apps/site/src/components/Demo.astro`:

```astro
---
import { DEMO_NOTE } from '../data/figures';
import samples from '../demo/samples.json';
import { MAX_INPUT } from '../demo/adapter';
const max = MAX_INPUT.toLocaleString('en-US');
---
<section class="demo" id="demo" aria-labelledby="demo-title" data-demo>
  <h2 id="demo-title" class="demo__title">Try the rules engine</h2>
  <p class="demo__privacy">Runs in your browser. Nothing you type is sent or stored.</p>
  <div class="demo__samples" role="group" aria-label="Sample requests from the demo data">
    {samples.map((s, i) => (
      <button type="button" class="button demo__chip" data-sample={i} aria-pressed="false" title={s.caption}>
        {s.label}
      </button>
    ))}
  </div>
  <label class="demo__label" for="demo-text">Or paste a support message</label>
  <textarea
    id="demo-text"
    class="demo__input"
    data-input
    rows="4"
    maxlength={MAX_INPUT}
    autocomplete="off"
    spellcheck="false"
  ></textarea>
  <div class="demo__actions">
    <button type="button" class="button button--primary" data-run>Screen it</button>
    <span class="demo__count" data-count>0 / {max}</span>
  </div>
  <div class="demo__result" data-result tabindex="-1">
    <p class="demo__hint">Pick a sample or paste a message, then press Screen it.</p>
  </div>
  <p class="demo__note">{DEMO_NOTE}</p>
  <div class="visually-hidden" aria-live="polite" data-live></div>
  <template data-error-template>
    <h3 class="result__verdict" data-error-heading tabindex="-1">Screening failed</h3>
    <p>Something went wrong while screening this text. Your text is still in the box.</p>
    <button type="button" class="button" data-retry>Try again</button>
  </template>
</section>

<script>
  import { watch } from '../demo/loader';
  const root = document.querySelector<HTMLElement>('[data-demo]');
  if (root) watch(root);
</script>

<style is:global>
  .demo {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-l);
    padding: 1rem;
  }
  .demo__title {
    font-size: 1.25rem;
    margin-bottom: 0.25rem;
  }
  .demo__privacy,
  .demo__note,
  .demo__count {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
  .demo__privacy {
    margin-bottom: 0.75rem;
  }
  .demo__samples {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
  }
  .demo__chip[aria-pressed='true'] {
    background: var(--mark);
    border-color: var(--mark-line);
  }
  .demo__label {
    display: block;
    font-weight: 600;
    font-size: 0.875rem;
    margin-bottom: 0.25rem;
  }
  .demo__input {
    display: block;
    width: 100%;
    min-height: 5.5rem;
    padding: 0.5rem 0.625rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-s);
    background: var(--paper);
    color: var(--ink);
    font: 0.875rem/1.5 var(--font-ledger);
    resize: vertical;
  }
  .demo__actions {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-block: 0.75rem;
  }
  .demo__result {
    border-top: 1px solid var(--border);
    padding-top: 0.75rem;
  }
  .demo__result:focus {
    outline: none;
  }
  .demo__note {
    margin: 0.75rem 0 0;
  }
  .result__verdict {
    font-size: 1.375rem;
    margin-bottom: 0.5rem;
  }
  .badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    list-style: none;
    margin: 0 0 0.75rem;
    padding: 0;
  }
  .badge,
  .tag {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-s);
    padding: 0.125rem 0.375rem;
    font: 600 0.75rem/1.4 var(--font-interface);
  }
  .badge--harm,
  .tag--harm {
    color: var(--danger);
    border-color: var(--danger);
  }
  .badge--device {
    font-family: var(--font-ledger);
    font-weight: 400;
  }
  .tag {
    margin-inline: 0.25rem;
    vertical-align: 0.1em;
  }
  .ledger {
    position: relative;
    isolation: isolate;
    font: 0.875rem/1.7 var(--font-ledger);
    overflow-wrap: anywhere;
  }
  .ledger__label {
    margin: 0;
    color: var(--ink-muted);
    font: 600 0.75rem/1.4 var(--font-interface);
  }
  .ledger__text {
    margin: 0 0 0.75rem;
    white-space: pre-wrap;
    max-width: none;
  }
  .ledger__seg--summary .ledger__text {
    font-weight: 700;
  }
  .howto {
    text-decoration: underline dashed var(--mark-line);
    text-underline-offset: 0.2em;
  }
  .neg {
    text-decoration-thickness: 1px;
  }
  .m--pending {
    background: transparent;
    box-shadow: none;
  }
  .sweep {
    position: absolute;
    z-index: -1;
    background: var(--mark);
    border-radius: var(--radius-s);
    transform-origin: left center;
    pointer-events: none;
  }
  .sweep--hollow {
    background: transparent;
    box-shadow: inset 0 0 0 1.5px var(--mark-line);
  }
</style>
```

`apps/site/src/components/Hero.astro`:

```astro
---
import Demo from './Demo.astro';
---
<section class="hero frame" aria-labelledby="hero-title">
  <div class="hero__lead">
    <h1 id="hero-title">Is this support request a complaint?</h1>
    <p>
      Nightround reads Jira Service Management requests and finds the ones that describe a medical
      device complaint. It quotes the sentence that makes each one a complaint, so a person can
      decide quickly. Try the rules engine here; in Jira, Forge LLM confirms each verdict.
    </p>
  </div>
  <Demo />
</section>

<style>
  .hero {
    display: grid;
    gap: 1rem;
    padding-block: 1rem 3rem;
  }
  .hero__lead p {
    font-size: 1rem;
    margin: 0;
  }
  @media (min-width: 64rem) {
    .hero {
      grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
      align-items: start;
      gap: 3rem;
      padding-block: 3rem 4rem;
    }
    .hero__lead p {
      font-size: 1.125rem;
    }
  }
</style>
```

Replace the `<main>` of `apps/site/src/pages/index.astro` with (Task 9 adds the other sections):

```astro
  <main id="main">
    <Hero />
  </main>
```

and add `import Hero from '../components/Hero.astro';` to its frontmatter.

- [ ] **Step 7: Build and run every site test**

Run: `npm run build -w @nightround/site && npx vitest run apps/site/test`
Expected: PASS, including the four budget tests. Record the two byte counts in the commit message body (print them with `node -e` if needed; do not raise a budget if over: shrink the loader or the island imports instead).

- [ ] **Step 8: Try it by hand**

Run: `npm run dev -w @nightround/site`, open the printed URL in the built-in browser, click each sample, paste text, press Screen it. Expected: verdict heading gets focus, marks sweep in, no console errors. Stop the dev server by its task id when done.

- [ ] **Step 9: Commit**

```bash
git add apps/site/src apps/site/test/dist.test.ts
git commit -m "feat(site): the demo island, intent loader, mark sweep and hero

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: The page sections and the image pipeline

**Files:**
- Create: `apps/site/src/components/ProofLine.astro`, `Header.astro`, `Problem.astro`, `InJira.astro`, `NightBand.astro`, `Numbers.astro`, `Trust.astro`, `Install.astro`, `Footer.astro`
- Modify: `apps/site/scripts/copy-assets.ts` (images), `apps/site/src/pages/index.astro`
- Test: `apps/site/test/dist.test.ts` (section order, figure links, image formats)

**Interfaces:**
- Consumes: `LINKS`, `blob` (Task 4); `FIGURES`, `NIGHT_ROUND`, `NIGHT_ROUND_SOURCE`, `SYNTHETIC_NOTE`, `STORE`, `PRIVACY` (Task 4); `ICONS` (Task 7); `Hero` (Task 8).
- Produces: section ids `#demo`, `#problem`, `#in-jira`, `#night-round`, `#numbers`, `#trust`, `#install`; `[data-figure]` on each figure row; `.site-header` (sticky, height `--header-h`).

- [ ] **Step 1: Write the failing tests**

Append to `apps/site/test/dist.test.ts`:

```ts
describe('page structure', () => {
  it('orders the sections as the spec does', () => {
    const html = indexHtml();
    const order = ['class="proof"', 'class="site-header"', 'id="hero-title"', 'id="problem"', 'id="in-jira"', 'id="night-round"', 'id="numbers"', 'id="trust"', 'id="install"', 'class="site-footer"'];
    const at = order.map((needle) => html.indexOf(needle));
    for (const [i, pos] of at.entries()) expect(pos, order[i]).toBeGreaterThan(-1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('links every figure to its source on GitHub', () => {
    const rows = indexHtml().split('data-figure=').slice(1);
    expect(rows.length).toBe(4);
    for (const row of rows) expect(row).toMatch(/href="https:\/\/github\.com\/[^"]+\/blob\/main\/docs\//);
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
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm run build -w @nightround/site && npx vitest run apps/site/test/dist.test.ts`
Expected: FAIL on "orders the sections" (`class="proof"` not found).

- [ ] **Step 3: Copy the images at build time**

In `apps/site/scripts/copy-assets.ts`, append these entries to `COPIES` (after the fonts):

```ts
  ['docs/marketplace/assets/highlight-1-quote.png', 'src/assets/marketplace/highlight-1-quote.png'],
  ['docs/marketplace/assets/highlight-2-clocks.png', 'src/assets/marketplace/highlight-2-clocks.png'],
  ['docs/marketplace/assets/highlight-3-night-round.png', 'src/assets/marketplace/highlight-3-night-round.png'],
  ['docs/marketplace/assets/logo-64.png', 'public/favicon.png'],
  ['docs/marketplace/assets/highlight-1-quote.png', 'public/og.png'],
```

and update its header comment to say it copies fonts and the Marketplace images.

- [ ] **Step 4: Write the sections**

`apps/site/src/components/ProofLine.astro`:

```astro
<p class="proof">
  <span>Runs on Atlassian</span><span aria-hidden="true"> · </span><span>no egress</span><span aria-hidden="true"> · </span><span>decision support only</span><span aria-hidden="true"> · </span><a href="#numbers">limits →</a>
</p>

<style>
  .proof {
    margin: 0;
    max-width: none;
    min-height: 1.5rem;
    padding: 0.25rem 1rem;
    background: var(--ink);
    color: var(--paper);
    font: 0.75rem/1.4 var(--font-ledger);
    text-align: center;
    text-wrap: balance;
  }
  .proof a {
    color: var(--paper);
  }
  .proof a:focus-visible {
    outline-color: var(--mark);
  }
</style>
```

`ink` on `paper` is 15.6:1 either way round, so the inverted proof line passes the same pair.

`apps/site/src/components/Header.astro`:

```astro
---
import { LINKS } from '../data/links';
---
<header class="site-header">
  <div class="frame site-header__inner">
    <a class="wordmark" href="/">Nightround</a>
    <nav aria-label="Page">
      <ul class="nav">
        <li><a href="#in-jira">How it works</a></li>
        <li><a href="#numbers">Numbers</a></li>
        <li><a href="#trust">Privacy</a></li>
        <li><a href={LINKS.repo}>GitHub</a></li>
      </ul>
    </nav>
    <a class="button button--primary" href="#install">Install</a>
  </div>
</header>

<style>
  .site-header {
    position: sticky;
    top: 0;
    z-index: 10;
    background: var(--paper);
    border-bottom: 1px solid var(--border);
  }
  .site-header__inner {
    display: flex;
    align-items: center;
    gap: 1rem;
    min-height: var(--header-h);
  }
  .wordmark {
    position: relative;
    color: var(--ink);
    font: 600 1.25rem/1 var(--font-proclaim);
    text-decoration: none;
    padding-bottom: 0.2rem;
  }
  .wordmark::after {
    content: '';
    position: absolute;
    left: 0;
    right: 35%;
    bottom: 0;
    height: 0.3rem;
    background: var(--mark);
    border-radius: var(--radius-s);
  }
  nav {
    margin-left: auto;
  }
  .nav {
    display: none;
    gap: 1.25rem;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .nav a {
    color: var(--ink);
    font-size: 0.9375rem;
  }
  @media (min-width: 48rem) {
    .nav {
      display: flex;
    }
  }
  @media (max-width: 47.99rem) {
    .site-header__inner > .button {
      margin-left: auto;
    }
  }
</style>
```

Below 48rem the nav links are hidden; the footer repeats them (How it works, Numbers, Privacy, GitHub), so nothing is unreachable.

`apps/site/src/components/Problem.astro`:

```astro
---
import { LINKS } from '../data/links';
---
<section id="problem" class="section frame" aria-labelledby="problem-title">
  <h2 id="problem-title">Most complaints do not look like complaints.</h2>
  <p>
    A customer asks for a refill. Three comments later they mention that the last cartridge leaked.
    Under ISO 13485 that request is now a complaint and must be evaluated, whatever it was filed as.
  </p>
  <p>
    On 28 January 2026 the FDA sent <a href={LINKS.fdaLetter}>a warning letter to Beta Bionics, Inc.</a>
    Among its findings: an event handled as a support case, closed, and confirmed as a complaint a
    year later. Nightround is built for that failure. It does not claim it would have caught those
    reports.
  </p>
</section>
```

`apps/site/src/components/InJira.astro` (mark boxes measured on the 1840 x 900 images; check them by eye in the Task 11 screenshots and adjust the percentages only):

```astro
---
import { Picture } from 'astro:assets';
import quote from '../assets/marketplace/highlight-1-quote.png';
import clocks from '../assets/marketplace/highlight-2-clocks.png';
import night from '../assets/marketplace/highlight-3-night-round.png';
import { NIGHT_ROUND } from '../data/figures';

const shots = [
  {
    id: 'quote',
    image: quote,
    title: 'The quote, not a score.',
    caption:
      'The panel shows the exact sentence that alleges a device deficiency, its ISO 13485 category, harm signals, the device and its lot.',
    alt: 'The Complaint determination panel on a Jira request, quoting the sentence about glucose rising after repeated occlusion alarms.',
  },
  {
    id: 'clocks',
    image: clocks,
    title: 'Nothing closes unevaluated.',
    caption:
      'A request cannot stay resolved until a person records complaint or not a complaint, and a complaint gets its reporting clocks counted from day 0.',
    alt: 'Reporting clocks for FDA and EU MDR on a request recorded as a complaint, each with its due date.',
  },
  {
    id: 'night',
    image: night,
    title: 'The night round.',
    caption:
      'One button reviews the requests closed in the last 30, 90 or 365 days and lists the possible missed complaints, each with its quote.',
    alt: `The Night round page: ${NIGHT_ROUND.reviewed} closed requests reviewed, ${NIGHT_ROUND.missed} possible missed complaints and ${NIGHT_ROUND.harmHeld} harm mentions held for a person.`,
  },
];
---
<section id="in-jira" class="section frame" aria-labelledby="in-jira-title">
  <h2 id="in-jira-title">In Jira</h2>
  <div class="shots">
    {shots.map((s) => (
      <figure class="shot">
        <div class="shot__frame">
          <Picture
            src={s.image}
            alt={s.alt}
            formats={['avif', 'webp']}
            fallbackFormat="webp"
            widths={[480, 960, 1840]}
            sizes="(min-width: 72rem) 34rem, (min-width: 48rem) 45vw, 92vw"
          />
          <span class={`shot__mark shot__mark--${s.id}`} aria-hidden="true"></span>
        </div>
        <figcaption>
          <strong>{s.title}</strong> {s.caption}
        </figcaption>
      </figure>
    ))}
  </div>
</section>

<style>
  .shots {
    display: grid;
    gap: 2rem;
  }
  @media (min-width: 48rem) {
    .shots {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  .shot {
    margin: 0;
  }
  .shot__frame {
    position: relative;
    aspect-ratio: 1840 / 900;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: var(--radius-l);
    background: var(--surface);
  }
  .shot__frame :global(img) {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .shot__mark {
    position: absolute;
    background: var(--mark);
    mix-blend-mode: multiply;
    border-radius: var(--radius-s);
  }
  .shot__mark--quote {
    left: 20.4%;
    top: 53.1%;
    width: 31.2%;
    height: 3.3%;
  }
  .shot__mark--clocks {
    left: 19.8%;
    top: 31.4%;
    width: 17.3%;
    height: 3.4%;
  }
  .shot__mark--night {
    left: 24.9%;
    top: 73.2%;
    width: 25%;
    height: 3.4%;
  }
  figcaption {
    margin-top: 0.75rem;
    max-width: 65ch;
  }
</style>
```

`apps/site/src/components/NightBand.astro`:

```astro
---
import { NIGHT_ROUND, NIGHT_ROUND_SOURCE } from '../data/figures';
import { blob } from '../data/links';

const { reviewed, missed, harmHeld } = NIGHT_ROUND;
const PER_ROW = 60;
const W = 4;
const GAP = 2;
const H = 10;
const ROW = 18;
// Positions are spread evenly for the drawing; the counts are the real demo run.
const spread = (count: number, offset: number) =>
  new Set(Array.from({ length: count }, (_, i) => Math.floor(((i + offset) / count) * reviewed)));
const missedAt = spread(missed, 0.5);
const harmAt = spread(harmHeld, 0.2);
const ticks = Array.from({ length: reviewed }, (_, i) => ({
  x: (i % PER_ROW) * (W + GAP),
  y: Math.floor(i / PER_ROW) * ROW,
  kind: missedAt.has(i) ? 'missed' : harmAt.has(i) ? 'harm' : 'reviewed',
}));
const width = PER_ROW * (W + GAP);
const height = Math.ceil(reviewed / PER_ROW) * ROW;
const label = `${reviewed} closed requests reviewed, ${missed} possible missed complaints, ${harmHeld} harm mentions held for a person.`;
---
<section id="night-round" class="night" aria-labelledby="night-title">
  <div class="frame section">
    <h2 id="night-title">The night round</h2>
    <p>
      The night round rereads requests that were closed without a complaint evaluation and lists the
      ones that may be complaints, each with its quote. Harm mentions are held for a person; the
      model never clears harm on its own.
    </p>
    <svg class="night__ticks" viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby="night-ticks-title">
      <title id="night-ticks-title">{label}</title>
      {ticks.map((t) =>
        t.kind === 'missed' ? (
          <rect x={t.x - 1} y={t.y - 3} width={W + 2} height={H + 6} rx="1" class="t-missed" />
        ) : t.kind === 'harm' ? (
          <rect x={t.x} y={t.y - 2} width={W} height={H + 4} rx="1" class="t-harm" />
        ) : (
          <rect x={t.x} y={t.y + 3} width={W} height={H - 6} class="t-reviewed" />
        ),
      )}
    </svg>
    <p class="night__count">
      <strong>{reviewed}</strong> closed requests reviewed → <mark class="m m--solid">{missed} possible missed complaints</mark> · {harmHeld} harm mentions held for a person
    </p>
    <ul class="night__legend">
      <li><span class="key key--missed"></span>Possible missed complaint</li>
      <li><span class="key key--harm"></span>Harm mention held for a person</li>
      <li><span class="key key--reviewed"></span>Reviewed</li>
    </ul>
    <p class="night__note">
      A demo result on synthetic data, not accuracy. <a href={blob(NIGHT_ROUND_SOURCE.path)}>{NIGHT_ROUND_SOURCE.label}</a>
    </p>
  </div>
</section>

<style>
  .night {
    background: var(--night);
    color: var(--night-ink);
  }
  .night a {
    color: var(--night-ink);
  }
  .night :focus-visible {
    outline-color: var(--mark);
  }
  .night__ticks {
    display: block;
    width: 100%;
    max-width: 40rem;
    height: auto;
    margin-block: 1.5rem;
  }
  .t-reviewed {
    fill: var(--night-muted);
  }
  .t-missed {
    fill: var(--mark);
  }
  .t-harm {
    fill: none;
    stroke: var(--mark);
    stroke-width: 1.2;
  }
  .night__count .m {
    color: var(--ink);
  }
  .night__legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.25rem;
    list-style: none;
    margin: 0 0 1rem;
    padding: 0;
    color: var(--night-muted);
    font-size: 0.875rem;
  }
  .key {
    display: inline-block;
    width: 0.375rem;
    height: 0.875rem;
    margin-right: 0.375rem;
    vertical-align: -0.1em;
    border-radius: 1px;
  }
  .key--missed {
    background: var(--mark);
  }
  .key--harm {
    box-shadow: inset 0 0 0 1.5px var(--mark);
  }
  .key--reviewed {
    background: var(--night-muted);
    height: 0.375rem;
    vertical-align: 0.1em;
  }
  .night__note {
    color: var(--night-muted);
    font-size: 0.875rem;
  }
</style>
```

`apps/site/src/components/Numbers.astro`:

```astro
---
import { FIGURES, SYNTHETIC_NOTE } from '../data/figures';
import { blob } from '../data/links';
const rows = FIGURES.map((f) => {
  const at = f.value.indexOf(f.marked);
  return { ...f, before: f.value.slice(0, at), after: f.value.slice(at + f.marked.length) };
});
---
<section id="numbers" class="section frame" aria-labelledby="numbers-title">
  <h2 id="numbers-title">Measured, with the misses</h2>
  <dl class="figures">
    {rows.map((f) => (
      <div class="figure" data-figure={f.id}>
        <dt>{f.label}</dt>
        <dd class="figure__value">{f.before}<mark class="m m--solid">{f.marked}</mark>{f.after}</dd>
        <dd class="figure__detail">
          {f.detail}{' '}
          {f.sources.map((s, i) => (
            <>{i > 0 ? ' · ' : ''}<a href={blob(s.path)}>{s.label}</a></>
          ))}
        </dd>
      </div>
    ))}
  </dl>
  <p class="figures__note">{SYNTHETIC_NOTE}</p>
</section>

<style>
  .figures {
    display: grid;
    gap: 1rem;
    margin: 1.5rem 0;
  }
  .figure {
    border-top: 1px solid var(--border);
    padding-top: 1rem;
  }
  @media (min-width: 48rem) {
    .figure {
      display: grid;
      grid-template-columns: 16rem minmax(0, 1fr);
      column-gap: 2rem;
    }
    .figure__detail {
      grid-column: 2;
    }
  }
  dt {
    font-weight: 600;
  }
  dd {
    margin: 0;
  }
  .figure__value {
    font: 1.125rem/1.5 var(--font-ledger);
  }
  .figure__detail {
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }
  .figures__note {
    font-weight: 600;
  }
</style>
```

`apps/site/src/components/Trust.astro`:

```astro
---
import { PRIVACY, STORE } from '../data/figures';
import { LINKS } from '../data/links';
---
<section id="trust" class="section frame" aria-labelledby="trust-title">
  <h2 id="trust-title">What it does with your data</h2>
  <ul class="trust">
    <li><strong>Runs on Atlassian.</strong> Nightround is a Forge app: request text stays in Atlassian, and the only model it calls is Forge LLM. No egress, no outside model.</li>
    <li><strong>Stores little.</strong> Issue keys, dates, Atlassian account IDs and quotes of at most {STORE.quoteMax} characters. No names, email addresses or profile data.</li>
    <li><strong>Reports personal data.</strong> Every {PRIVACY.reportDays} days it reports the account IDs it stores to Atlassian, and erases closed accounts.</li>
    <li><strong>Open source.</strong> MIT licence; <a href={LINKS.repo}>read every line on GitHub</a>.</li>
  </ul>
  <p class="trust__statement">
    Nightround is decision support. It is not validated software, it does not replace the person
    responsible for complaint handling, and it files nothing with any regulator.
  </p>
  <p><a href={LINKS.privacy}>Privacy notes</a> · <a href={LINKS.repo}>Source code</a></p>
</section>

<style>
  .trust {
    display: grid;
    gap: 0.75rem;
    max-width: 65ch;
    padding-left: 1.25rem;
  }
  .trust__statement {
    border-left: 0.3rem solid var(--mark);
    padding-left: 1rem;
    font-weight: 600;
  }
</style>
```

`apps/site/src/components/Install.astro`:

```astro
---
import { ICONS } from '../icons';
import { LINKS } from '../data/links';
const marketplace = LINKS.marketplace;
---
<section id="install" class="section frame" aria-labelledby="install-title">
  <h2 id="install-title">Start with a test site</h2>
  {marketplace ? (
    <p>Nightround is free on the Atlassian Marketplace.</p>
  ) : (
    <p>
      Nightround is free. It is waiting for Marketplace approval; until then it installs from a
      Forge installation link. Say which kind of site you will try it on.
    </p>
  )}
  <p class="install__actions">
    {marketplace ? (
      <a class="button button--primary" href={marketplace}>Get it on the Marketplace</a>
    ) : (
      <a class="button button--primary" href={LINKS.installLink}>Ask for an installation link</a>
    )}
    <a class="button" href={LINKS.judges}>Try it on a test site first <Fragment set:html={ICONS.arrow} /></a>
    <a class="button" href={LINKS.repo}>Read the code</a>
  </p>
</section>

<style>
  .install__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
  }
</style>
```

`apps/site/src/components/Footer.astro`:

```astro
---
import { LINKS } from '../data/links';
---
<footer class="site-footer">
  <div class="frame">
    <p class="site-footer__promise">No trackers · No cookies.</p>
    <ul class="site-footer__links">
      <li><a href="#in-jira">How it works</a></li>
      <li><a href="#numbers">Numbers</a></li>
      <li><a href="#trust">Privacy</a></li>
      <li><a href={LINKS.repo}>GitHub</a></li>
      <li><a href={LINKS.licence}>MIT licence</a></li>
      <li><a href={LINKS.devpost}>Devpost</a></li>
      <li><a href={LINKS.video}>Video</a></li>
    </ul>
    <p>Built for Codegeist 2026.</p>
  </div>
</footer>

<style>
  .site-footer {
    border-top: 1px solid var(--border);
    padding-block: 2rem;
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }
  .site-footer__promise {
    color: var(--ink);
    font: 0.875rem/1.4 var(--font-ledger);
  }
  .site-footer__links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.25rem;
    list-style: none;
    margin: 0 0 1rem;
    padding: 0;
  }
</style>
```

Final `apps/site/src/pages/index.astro`:

```astro
---
import Base from '../layouts/Base.astro';
import Footer from '../components/Footer.astro';
import Header from '../components/Header.astro';
import Hero from '../components/Hero.astro';
import InJira from '../components/InJira.astro';
import Install from '../components/Install.astro';
import NightBand from '../components/NightBand.astro';
import Numbers from '../components/Numbers.astro';
import Problem from '../components/Problem.astro';
import ProofLine from '../components/ProofLine.astro';
import Trust from '../components/Trust.astro';
---
<Base
  title="Nightround: find the complaints hidden in Jira Service Management requests"
  description="Nightround reads Jira Service Management requests, finds the ones that describe a medical device complaint, and quotes the sentence that makes each one a complaint."
>
  <ProofLine />
  <Header />
  <main id="main">
    <Hero />
    <Problem />
    <InJira />
    <NightBand />
    <Numbers />
    <Trust />
    <Install />
  </main>
  <Footer />
</Base>
```

- [ ] **Step 5: Build and run every site test**

Run: `npm run build -w @nightround/site && npx vitest run apps/site/test`
Expected: PASS. Astro may emit a `style=` attribute for `<Picture>`; if `grep -c 'style="' apps/site/dist/index.html` is above 0, find the source and remove it (Task 10's CSP blocks style attributes).

- [ ] **Step 6: Commit**

```bash
git add apps/site/src apps/site/scripts/copy-assets.ts apps/site/test/dist.test.ts
git commit -m "feat(site): page sections, night band and the screenshot pipeline

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Security headers, CSP hashes, a local server and repo checks on the build

**Files:**
- Create: `apps/site/vercel.json`, `apps/site/scripts/csp.ts`, `apps/site/scripts/serve.ts`
- Modify: `apps/site/package.json` (build appends the CSP step; `serve` script)
- Test: `apps/site/test/headers.test.ts`, `apps/site/test/dist.test.ts` (hosts, private data, English only)

**Interfaces:**
- Consumes: the built `dist/`; `ALLOWED_HOSTS` (Task 4).
- Produces: `inlineHashes(html: string): { scripts: string[]; styles: string[] }`, `buildCsp(distDir: string): string`, `writeCsp(siteDir?: string): void` (csp.ts); `PORT = 4322`, `startServer(port?: number, siteDir?: string): Promise<import('node:http').Server>` (serve.ts), which serves `dist/` with the exact headers of `vercel.json` and gzip.

- [ ] **Step 1: Write the failing tests**

Create `apps/site/test/headers.test.ts`:

```ts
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
    for (const directive of ["default-src 'self'", "img-src 'self' data:", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'"]) {
      expect(csp).toContain(directive);
    }
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|\*/);
  });

  it('sets the other headers', () => {
    expect(header('Referrer-Policy')).toBe('no-referrer');
    expect(header('X-Content-Type-Options')).toBe('nosniff');
    expect(header('Permissions-Policy')).toMatch(/camera=\(\).*microphone=\(\).*geolocation=\(\)/);
  });

  it('has no style attributes in the HTML (the CSP would block them)', () => {
    expect(readFileSync(join(distDir, 'index.html'), 'utf8')).not.toMatch(/\sstyle="/);
  });
});
```

Append to `apps/site/test/dist.test.ts` (add `import { execSync } from 'node:child_process';`, `import { ALLOWED_HOSTS } from '../src/data/links.ts';` and `siteDir` to the `./helpers.ts` import):

```ts
const TEXT = /\.(html|js|css|json|txt|xml|svg)$/;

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
    for (const file of files(distDir).filter((f) => TEXT.test(f))) {
      const text = readFileSync(file, 'utf8');
      for (const [what, re] of patterns) expect(re.test(text), `${what} in ${file}`).toBe(false);
      for (const name of names) expect(text.includes(name), `a private name in ${file}`).toBe(false);
    }
  });

  it('is English only (no Vietnamese letters in sources or output)', () => {
    // Written as escapes so this file holds no Vietnamese itself: the letters with a breve,
    // circumflex or horn, d with stroke, and the Latin Extended Additional block of Vietnamese tones.
    const vietnamese = /[\u0102\u0103\u00C2\u00E2\u0110\u0111\u00CA\u00EA\u00D4\u00F4\u01A0\u01A1\u01AF\u01B0\u1EA0-\u1EF9]/;
    const roots = ['src', 'scripts', 'test'].map((d) => join(siteDir, d));
    const sources = roots.flatMap((r) => files(r)).filter((f) => /\.(ts|astro|css|json|mjs|md)$/.test(f));
    for (const file of [...sources, ...files(distDir).filter((f) => f.endsWith('.html'))]) {
      expect(vietnamese.test(readFileSync(file, 'utf8')), file).toBe(false);
    }
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run apps/site/test/headers.test.ts`
Expected: FAIL, `ENOENT` for `vercel.json` or cannot resolve `../scripts/csp.ts`.

- [ ] **Step 3: Implement**

`apps/site/vercel.json` (the CSP value is rewritten by every build; `"framework": null` serves the folder as static files):

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": null,
  "cleanUrls": true,
  "trailingSlash": false,
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Content-Security-Policy", "value": "default-src 'self'" },
        { "key": "Referrer-Policy", "value": "no-referrer" },
        {
          "key": "Permissions-Policy",
          "value": "accelerometer=(), autoplay=(), browsing-topics=(), camera=(), display-capture=(), encrypted-media=(), fullscreen=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), midi=(), payment=(), picture-in-picture=(), publickey-credentials-get=(), screen-wake-lock=(), serial=(), usb=(), xr-spatial-tracking=()"
        },
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "Cross-Origin-Opener-Policy", "value": "same-origin" }
      ]
    },
    {
      "source": "/_astro/(.*)",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }]
    }
  ]
}
```

Only feature names Chrome recognizes are listed: an unknown one logs a console error, which would cost Lighthouse Best Practices.

`apps/site/scripts/csp.ts`:

```ts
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
  const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => hash(m[1] ?? ''));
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
```

`apps/site/scripts/serve.ts`:

```ts
// Serves dist/ on 127.0.0.1 with the exact headers of vercel.json and gzip, for e2e and
// Lighthouse. Usage: npm run serve -w @nightround/site
import { readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const site = fileURLToPath(new URL('..', import.meta.url));
export const PORT = 4322;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
};
const COMPRESSIBLE = /^(text\/|application\/json|image\/svg)/;

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

export function startServer(port = PORT, siteDir = site): Promise<Server> {
  const dist = resolve(siteDir, 'dist');
  const config = JSON.parse(readFileSync(join(siteDir, 'vercel.json'), 'utf8')) as VercelConfig;
  const headersFor = (path: string) =>
    config.headers.filter((h) => new RegExp(`^${h.source}$`).test(path)).flatMap((h) => h.headers);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const path = decodeURIComponent(url.pathname);
    let file = resolve(dist, `.${path.endsWith('/') ? `${path}index.html` : path}`);
    if (file !== dist && !file.startsWith(dist + sep)) {
      res.writeHead(403).end();
      return;
    }
    let status = 200;
    let body: Buffer;
    try {
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      body = await readFile(file);
    } catch {
      try {
        file = `${file}.html`; // cleanUrls
        body = await readFile(file);
      } catch {
        status = 404;
        file = join(dist, '404.html');
        body = await readFile(file).catch(() => Buffer.from('Not found'));
      }
    }
    for (const h of headersFor(path)) res.setHeader(h.key, h.value);
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    res.setHeader('Content-Type', type);
    if (COMPRESSIBLE.test(type) && /\bgzip\b/.test(String(req.headers['accept-encoding']))) {
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      body = gzipSync(body);
    }
    res.writeHead(status).end(body);
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await startServer();
  console.log(`serve: dist at http://127.0.0.1:${PORT}/`);
}
```

`apps/site/package.json` scripts become:

```json
"scripts": {
  "build": "node scripts/copy-assets.ts && tsc -p tsconfig.json --noEmit && astro build && node scripts/csp.ts",
  "dev": "node scripts/copy-assets.ts && astro dev",
  "samples": "node scripts/pick-samples.ts",
  "serve": "node scripts/serve.ts"
},
```

- [ ] **Step 4: Build and run every site test**

Run: `npm run build -w @nightround/site && npx vitest run apps/site/test`
Expected: PASS. If the private-data test fires on an email-shaped string inside a bundled library, read the match: if it is not an address (for example a regex source), narrow the pattern to require a letter before `@` and say so in the commit; never drop the check.

- [ ] **Step 5: Smoke-test the server**

Run (background): `npm run serve -w @nightround/site`, then `curl -sI http://127.0.0.1:4322/ | grep -i -E "content-security|referrer|permissions|nosniff"`.
Expected: the four headers. Stop the server by its task id.

- [ ] **Step 6: Run the whole repo check**

Run: `npm run check`
Expected: lint, build (including the site), all tests and both evals pass.

- [ ] **Step 7: Commit**

```bash
git add apps/site
git commit -m "feat(site): strict CSP with build hashes, security headers, local server, build checks

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: End-to-end tests with Playwright and axe, and the screenshots

**Files:**
- Create: `apps/site/playwright.config.ts`, `apps/site/test/e2e/helpers.ts`, `apps/site/test/e2e/page.spec.ts`, `apps/site/test/e2e/demo.spec.ts`
- Modify: `apps/site/package.json` (`e2e` script, dev deps), root `package.json` (`site:e2e`)
- Evidence: `docs/superpowers/plans/2026-12-11-landing-page-evidence/e2-e2e.txt`, `s-390.png`, `s-768.png`, `s-1440.png`

**Interfaces:**
- Consumes: `startServer`/`PORT` (Task 10, through `npm run serve`); `toView` (Task 6); `samples.json` (Task 5); the DOM contract of Task 8.
- Produces: `npm run site:e2e` (root) runs every spec against the production build.

- [ ] **Step 1: Install and configure**

```bash
npm install -w @nightround/site -D -E @playwright/test@1.66.0 @axe-core/playwright@4.14.1
npx playwright install chromium
```

`apps/site/playwright.config.ts`:

```ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'test/e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  outputDir: 'test-results',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:4322' },
  webServer: {
    command: 'node scripts/serve.ts',
    url: 'http://127.0.0.1:4322/',
    reuseExistingServer: false,
  },
});
```

Scripts: `apps/site/package.json` gains `"e2e": "playwright test"`; root `package.json` gains `"site:e2e": "npm run e2e -w @nightround/site"`.

`apps/site/test/e2e/helpers.ts`:

```ts
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export const WIDTHS = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
] as const;

/** Records every request to another host, every CSP violation and every console error. */
export async function watchPage(page: Page) {
  const foreign: string[] = [];
  const errors: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).host !== '127.0.0.1:4322') foreign.push(r.url());
  });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  return { foreign, errors };
}

export async function expectAxeClean(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
}

export async function expectNoHorizontalScroll(page: Page) {
  const [scroll, client] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(scroll).toBeLessThanOrEqual(client);
}
```

- [ ] **Step 2: Write the page spec**

`apps/site/test/e2e/page.spec.ts`:

```ts
import { expect, test } from '@playwright/test';
import { expectAxeClean, expectNoHorizontalScroll, watchPage, WIDTHS } from './helpers.ts';

for (const size of WIDTHS) {
  test.describe(`at ${size.width} x ${size.height}`, () => {
    test.use({ viewport: size });

    test('loads clean: no foreign request, no console error, no horizontal scroll, axe clean', async ({ page }) => {
      const seen = await watchPage(page);
      await page.goto('/');
      await expectNoHorizontalScroll(page);
      await expectAxeClean(page);
      await page.screenshot({ path: `test-results/screens/s-${size.width}.png`, fullPage: true });
      expect(seen.foreign).toEqual([]);
      expect(seen.errors).toEqual([]);
    });

    test('keeps every focused element visible and out from under the sticky header', async ({ page }) => {
      await page.goto('/');
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press('Tab');
        const state = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          const header = document.querySelector('.site-header');
          if (!el || el === document.body || !header) return null;
          const inHeader = header.contains(el) || el.closest('.proof') !== null || el.classList.contains('skip');
          return {
            inHeader,
            top: el.getBoundingClientRect().top,
            headerBottom: header.getBoundingClientRect().bottom,
            outline: getComputedStyle(el).outlineStyle,
          };
        });
        if (!state) continue;
        expect(state.outline).not.toBe('none');
        if (!state.inHeader) expect(state.top).toBeGreaterThanOrEqual(state.headerBottom - 1);
      }
    });
  });
}

test.describe('first viewport', () => {
  for (const size of [WIDTHS[0], WIDTHS[2]]) {
    test(`shows the demo and its Screen it button at ${size.width} x ${size.height}`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto('/');
      const button = page.getByRole('button', { name: 'Screen it' });
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(size.height);
      await expect(page.getByRole('heading', { name: 'Try the rules engine' })).toBeInViewport();
    });
  }
});

test('loads no engine before intent, then loads it on pointer', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', (r) => {
    if (r.resourceType() === 'script') scripts.push(r.url());
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(scripts.some((u) => /\/island\./.test(u))).toBe(false);
  await page.locator('[data-demo]').hover();
  await expect.poll(() => scripts.some((u) => /\/island\./.test(u))).toBe(true);
});

test('links every figure to its source', async ({ page }) => {
  await page.goto('/');
  const rows = page.locator('[data-figure]');
  await expect(rows).toHaveCount(4);
  for (const row of await rows.all()) {
    await expect(row.locator('a[href^="https://github.com/"]').first()).toBeVisible();
  }
});

// Review Focus 5: a long unbroken token wraps at 390 px.
test('long token: a pasted unbroken string does not scroll the page sideways at 390 px', async ({ page }) => {
  await page.setViewportSize(WIDTHS[0]);
  await page.goto('/');
  await page.locator('[data-input]').fill(`(01)09520000123451(17)270630(10)${'A'.repeat(300)} the pump leaked`);
  await page.getByRole('button', { name: 'Screen it' }).click();
  await expect(page.locator('[data-result-heading]')).toBeFocused();
  await expectNoHorizontalScroll(page);
});
```

- [ ] **Step 3: Write the demo spec**

`apps/site/test/e2e/demo.spec.ts`:

```ts
import { expect, test } from '@playwright/test';
import { toView } from '../../src/demo/adapter.ts';
import samples from '../../src/demo/samples.json' with { type: 'json' };
import { expectAxeClean, watchPage } from './helpers.ts';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
});

test('shows the empty state before the first run, axe clean', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-result]')).toContainText('Pick a sample or paste a message');
  await expectAxeClean(page);
});

for (const [i, s] of samples.entries()) {
  test(`sample ${i + 1} (${s.seedId}) shows the engine's verdict, axe clean`, async ({ page }) => {
    const expected = toView({ summary: s.summary, description: s.description });
    await page.goto('/');
    await page.locator(`[data-sample="${i}"]`).click();
    const heading = page.locator('[data-result-heading]');
    await expect(heading).toHaveText(expected.verdictLabel);
    await expect(heading).toBeFocused();
    await expect(page.locator(`[data-sample="${i}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-live]')).toHaveText(expected.announcement);
    await expect(page.locator('[data-result] [data-sweep]')).toHaveCount(
      expected.segments.flatMap((seg) => seg.blocks.filter((b) => b.kind === 'evidence')).length,
    );
    await expectAxeClean(page);
  });
}

test('pasted text runs, with a negated mention struck through', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-input]').fill('No leak, but the occlusion alarm went off twice.');
  await page.getByRole('button', { name: 'Screen it' }).click();
  await expect(page.locator('[data-result-heading]')).toHaveText('Complaint possible');
  await expect(page.locator('[data-result] s.neg')).toHaveText('leak');
  await expect(page.locator('[data-result] .tag--negated')).toHaveText('Negated');
});

// Review Focus 2: pasted HTML shows as text.
test('pasted HTML is shown as text and never runs', async ({ page }) => {
  const seen = await watchPage(page);
  await page.goto('/');
  await page.locator('[data-input]').fill('<img src=x onerror="document.title=1"> the cartridge leaked');
  await page.getByRole('button', { name: 'Screen it' }).click();
  await expect(page.locator('[data-result-heading]')).toBeVisible();
  await expect(page.locator('[data-result] img')).toHaveCount(0);
  await expect(page.locator('[data-result] .ledger')).toContainText('<img src=x');
  expect(await page.title()).not.toBe('1');
  expect(seen.foreign).toEqual([]);
});

test('keeps the text in the browser: no request, no storage, no URL change, no cookie', async ({ page, context }) => {
  await page.goto('/');
  await page.locator('[data-demo]').hover();
  await page.waitForLoadState('networkidle');
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  const before = page.url();
  await page.locator('[data-input]').fill('The pump stopped and my glucose went to 320.');
  await page.getByRole('button', { name: 'Screen it' }).click();
  await expect(page.locator('[data-result-heading]')).toBeVisible();
  expect(requests).toEqual([]);
  expect(page.url()).toBe(before);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  expect(await context.cookies()).toEqual([]);
  await page.reload();
  await expect(page.locator('[data-input]')).toHaveValue('');
});

test('asks for text when Screen it is pressed on an empty box', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Screen it' }).click();
  await expect(page.locator('[data-result]')).toContainText('Paste a message first');
  await expect(page.locator('[data-input]')).toBeFocused();
});

test('caps the box at 4,000 characters and still runs', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-input]').fill('The occlusion alarm went off. '.repeat(200));
  expect((await page.locator('[data-input]').inputValue()).length).toBeLessThanOrEqual(4000);
  await page.getByRole('button', { name: 'Screen it' }).click();
  await expect(page.locator('[data-result-heading]')).toHaveText('Complaint likely');
});

test('works from the keyboard alone', async ({ page }) => {
  await page.goto('/');
  let found = false;
  for (let i = 0; i < 20 && !found; i++) {
    await page.keyboard.press('Tab');
    found = await page.evaluate(() => document.activeElement?.getAttribute('data-sample') === '0');
  }
  expect(found).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-result-heading]')).toBeFocused();
  await page.locator('[data-input]').focus();
  await page.keyboard.type('The cartridge leaked twice.');
  await page.keyboard.press('Control+Enter');
  await expect(page.locator('[data-result-heading]')).toBeFocused();
});

test('sweeps with transform only, and fades in 120 ms under reduced motion', async ({ page }) => {
  const props = () =>
    page.evaluate(() =>
      document.getAnimations().map((a) => {
        const effect = a.effect as KeyframeEffect;
        const keys = Object.keys(effect.getKeyframes()[0] ?? {}).filter(
          (k) => !['offset', 'computedOffset', 'easing', 'composite'].includes(k),
        );
        return { keys, duration: Number(effect.getTiming().duration) };
      }),
    );
  await page.goto('/');
  await page.locator('[data-sample="0"]').click();
  await expect(page.locator('[data-result-heading]')).toBeVisible();
  for (const a of await props()) expect(a.keys).toEqual(['transform']);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('[data-sample="1"]').click();
  await expect(page.locator('[data-result-heading]')).toBeVisible();
  const reduced = await props();
  expect(reduced.length).toBeGreaterThan(0);
  for (const a of reduced) {
    expect(a.keys).toEqual(['opacity']);
    expect(a.duration).toBeLessThanOrEqual(120);
  }
});

// Review Focus 1: a click before the island has loaded runs once when it arrives.
test('click before load: the sample runs exactly once when the island arrives', async ({ page }) => {
  let release: () => void = () => {};
  const gate = new Promise<void>((ok) => {
    release = ok;
  });
  await page.route(/\/island\.[^/]+\.js$/, async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto('/');
  await page.locator('[data-sample="0"]').click();
  await expect(page.locator('[data-result-heading]')).toHaveCount(0);
  release();
  await expect(page.locator('[data-result-heading]')).toHaveCount(1);
  await expect(page.locator('[data-result-heading]')).toBeFocused();
});

// Review Focus 3: the island fails to load.
test('island fails: shows the error state with a retry and keeps the text', async ({ page }) => {
  await page.route(/\/island\.[^/]+\.js$/, (route) => route.abort());
  await page.goto('/');
  await page.locator('[data-input]').fill('The cartridge leaked.');
  await page.getByRole('button', { name: 'Screen it' }).click();
  await expect(page.locator('[data-error-heading]')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(page.locator('[data-input]')).toHaveValue('The cartridge leaked.');
  await expectAxeClean(page);
});
```

- [ ] **Step 4: Run the e2e suite**

Run: `npm run build -w @nightround/site && npm run site:e2e`
Expected: every test passes. Fix the page, never the test thresholds. Two likely first failures and their fixes:
- First viewport at 390 x 844 fails: tighten spacing in `Hero.astro`/`Demo.astro` (padding, `rows`, chip gaps); do not cut the lead's three sentences.
- axe `color-contrast` on an element: use a token pair that `tokens.test.ts` already checks.

- [ ] **Step 5: Review the screenshots by eye and save proof**

Open `apps/site/test-results/screens/s-390.png`, `s-768.png`, `s-1440.png` with the Read tool. Check: the 60-second read on 390 (question, what it does, the demo, the trust line), the three image marks sit on the quoted lines (adjust the `.shot__mark--*` percentages only if not), no overlap or clipping. Then:

```bash
mkdir -p docs/superpowers/plans/2026-12-11-landing-page-evidence
cp apps/site/test-results/screens/s-*.png docs/superpowers/plans/2026-12-11-landing-page-evidence/
npm run site:e2e 2>&1 | PROOF_DIR="$PWD/docs/superpowers/plans/2026-12-11-landing-page-evidence" bash apps/forge/scripts/save-proof.sh e2-e2e "Playwright and axe on the production build (npm run site:e2e)"
```

- [ ] **Step 6: Commit**

```bash
git add apps/site package.json package-lock.json docs/superpowers/plans/2026-12-11-landing-page-evidence
git commit -m "test(site): e2e with axe at three widths, demo states, privacy and screenshots

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Lighthouse, the local proof and the pull request

**Files:**
- Create: `apps/site/scripts/lighthouse.ts`
- Modify: `apps/site/package.json` (`lighthouse` script, dev dep), root `package.json` (`site:lighthouse`)
- Evidence: `e1-check.txt`, `e3-lighthouse-local.txt`, `README.md` in the evidence folder

**Interfaces:**
- Consumes: `startServer`, `PORT` (Task 10); Playwright's Chromium (Task 11).
- Produces: `npm run site:lighthouse [-- <url>]`: three mobile runs, prints the medians as JSON, exits 1 on any budget miss.

- [ ] **Step 1: Install and write the script**

```bash
npm install -w @nightround/site -D -E lighthouse@13.8.0
```

`apps/site/scripts/lighthouse.ts`:

```ts
// Lighthouse, mobile (the default config), median of 3 runs, against the local production build
// or a URL. Fails on any score under 100, LCP over 1.5 s, CLS over 0 or TBT over 50 ms.
// Usage: npm run site:lighthouse            (serves dist/ with the vercel.json headers)
//        npm run site:lighthouse -- <url>
import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';
import { PORT, startServer } from './serve.ts';

const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'] as const;
const RUNS = 3;
const DEBUG_PORT = 9333;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number;

const target = process.argv[2];
const server = target ? null : await startServer();
const url = target ?? `http://127.0.0.1:${PORT}/`;
const browser = await chromium.launch({
  channel: 'chromium',
  args: [`--remote-debugging-port=${DEBUG_PORT}`],
});
const scores: Record<string, number[]> = Object.fromEntries(CATEGORIES.map((c) => [c, []]));
const lcp: number[] = [];
const cls: number[] = [];
const tbt: number[] = [];
try {
  for (let i = 0; i < RUNS; i++) {
    const result = await lighthouse(url, {
      port: DEBUG_PORT,
      output: 'json',
      logLevel: 'error',
      onlyCategories: [...CATEGORIES],
    });
    if (!result) throw new Error('lighthouse returned no result');
    const { lhr } = result;
    for (const c of CATEGORIES) scores[c]?.push(Math.round((lhr.categories[c]?.score ?? 0) * 100));
    lcp.push(lhr.audits['largest-contentful-paint']?.numericValue ?? Number.POSITIVE_INFINITY);
    cls.push(lhr.audits['cumulative-layout-shift']?.numericValue ?? Number.POSITIVE_INFINITY);
    tbt.push(lhr.audits['total-blocking-time']?.numericValue ?? Number.POSITIVE_INFINITY);
  }
} finally {
  await browser.close();
  server?.close();
}

const summary = {
  target: target ? url : 'local production build',
  runs: RUNS,
  ...Object.fromEntries(CATEGORIES.map((c) => [c, median(scores[c] ?? [])])),
  lcpMs: Math.round(median(lcp)),
  cls: median(cls),
  tbtMs: Math.round(median(tbt)),
} as Record<string, number | string>;
console.log(JSON.stringify(summary, null, 2));

const failures = [
  ...CATEGORIES.filter((c) => Number(summary[c]) < 100).map((c) => `${c} ${summary[c]} < 100`),
  ...(Number(summary.lcpMs) > 1500 ? [`LCP ${summary.lcpMs} ms > 1500 ms`] : []),
  ...(Number(summary.cls) > 0 ? [`CLS ${summary.cls} > 0`] : []),
  ...(Number(summary.tbtMs) > 50 ? [`TBT ${summary.tbtMs} ms > 50 ms`] : []),
];
if (failures.length > 0) {
  console.error(`lighthouse: budget missed: ${failures.join('; ')}`);
  process.exitCode = 1;
}
```

Scripts: `apps/site/package.json` gains `"lighthouse": "node scripts/lighthouse.ts"`; root gains `"site:lighthouse": "npm run lighthouse -w @nightround/site --"`.

- [ ] **Step 2: Run it**

Run: `npm run build -w @nightround/site && npm run site:lighthouse`
Expected: performance, accessibility, best-practices and seo all 100; `lcpMs` at most 1500; `cls` 0; `tbtMs` at most 50; exit code 0.

If a budget is missed, read that run's failing audits (rerun one Lighthouse pass with `output: 'html'` in a scratch copy of the script, outside the repo) and fix the page. Typical causes: a font preload competing with the HTML (drop the Inter preload and recheck), an image without explicit size, a console error. Never change a threshold.

- [ ] **Step 3: Save the local proof**

```bash
E="$PWD/docs/superpowers/plans/2026-12-11-landing-page-evidence"
npm run check 2>&1 | tail -40 | PROOF_DIR="$E" bash apps/forge/scripts/save-proof.sh e1-check "npm run check (lint, build with the site, all unit tests, evals), tail"
npm run site:lighthouse 2>&1 | PROOF_DIR="$E" bash apps/forge/scripts/save-proof.sh e3-lighthouse-local "Lighthouse mobile, median of 3, local production build with the vercel.json headers"
```

Write `docs/superpowers/plans/2026-12-11-landing-page-evidence/README.md`:

```markdown
# Landing page evidence

- `e1-check.txt`: `npm run check` with the site in the build and its unit tests.
- `e2-e2e.txt`: Playwright and axe on the production build at 390, 768 and 1440 px.
- `e3-lighthouse-local.txt`: Lighthouse mobile, median of 3 runs, local production build.
- `s-390.png`, `s-768.png`, `s-1440.png`: full-page screenshots, reviewed by eye.
- Deploy proof (`d1`, `d2`, `e4`, `e5`) is added after the first production deploy.
```

- [ ] **Step 4: Commit, push and open the PR**

```bash
git add apps/site package.json package-lock.json docs/superpowers/plans/2026-12-11-landing-page-evidence
git commit -m "feat(site): Lighthouse median-of-3 budget script and local proof

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push -u origin feat/landing-page
gh pr create --title "Landing page: static Astro site with the rules-engine demo" --body "$(cat <<'EOF'
Implements docs/superpowers/plans/2026-12-11-landing-page.md (spec: docs/superpowers/specs/2026-12-11-landing-page-design.md).

- apps/site: static Astro page, one intent-loaded island running @nightround/screening and @nightround/udi
- packages/screening: exports sentenceBounds (no behaviour change)
- Budgets pinned in tests: first-load JS <= 1.5 kB gzip, all JS <= 60 kB gzip, no node: imports, strict CSP with build hashes, no private data, English only
- Proof: docs/superpowers/plans/2026-12-11-landing-page-evidence/ (check, e2e + axe, Lighthouse, screenshots)

Not deployed yet: the production deploy waits for the user's yes.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

Then follow the session's PR rules (bind the PR, read CI).

---

### Task 13: Deploy to Vercel, link it, and record the proof

**Files:**
- Create: `apps/site/scripts/deploy.sh`, `apps/site/scripts/mask-vercel.sed`
- Modify: `apps/site/package.json` (`deploy` script), `README.md` (site link), `apps/site/astro.config.mjs` and `apps/site/src/data/links.ts` only if the project URL differs from `nightround.vercel.app`
- Evidence: `d1-deploy-preview.txt`, `d2-deploy-prod.txt`, `e4-lighthouse-prod.txt`, `e5-headers-prod.txt`
- Handoff: `.claude/handoff/TAKEOVER.md` (new STATUS line), memory `codegeist-2026-project.md`

**Interfaces:**
- Consumes: the built `dist/` and `vercel.json` (Task 10); `npm run site:lighthouse -- <url>` (Task 12).
- Produces: the live site URL, recorded in the README, the evidence and the handoff.

- [ ] **Step 1: Write the deploy script and the mask**

`apps/site/scripts/deploy.sh`:

```bash
#!/usr/bin/env bash
# Builds the site and deploys dist/ with vercel.json as a static Vercel project named "nightround".
# Usage: bash apps/site/scripts/deploy.sh            (preview)
#        bash apps/site/scripts/deploy.sh --prod     (production; needs the user's yes first)
# Pipe the output through scripts/mask-vercel.sed before saving it anywhere.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
out=.deploy
mkdir -p "$out"
find "$out" -mindepth 1 -maxdepth 1 ! -name .vercel -exec rm -rf {} +
cp -R dist/. "$out/"
cp vercel.json "$out/vercel.json"
if [ ! -f "$out/.vercel/project.json" ]; then
  vercel link --yes --project nightround --cwd "$out"
fi
vercel deploy --cwd "$out" --yes "$@"
```

`apps/site/scripts/mask-vercel.sed`:

```sed
# Masks the Vercel team or account name in CLI output: dashboard paths, deployment hostnames
# and "scope" lines. The production alias nightround.vercel.app is not masked.
s#vercel\.com/[A-Za-z0-9_.-]+/#vercel.com/<team>/#g
s#(nightround-[a-z0-9]+)-[a-z0-9-]+\.vercel\.app#\1-<team>.vercel.app#g
s#((Linked to|scope|Scope|as) )[A-Za-z0-9_.-]+#\1<team>#g
```

`apps/site/package.json` gains `"deploy": "bash scripts/deploy.sh"`.

- [ ] **Step 2: Deploy a preview and check it**

Run: `bash apps/site/scripts/deploy.sh 2>&1 | sed -E -f apps/site/scripts/mask-vercel.sed | PROOF_DIR="$PWD/docs/superpowers/plans/2026-12-11-landing-page-evidence" bash apps/forge/scripts/save-proof.sh d1-deploy-preview "First preview deploy (vercel deploy, masked)"`

Then check the proof holds no account name (prints only a count; expected `0`):

```bash
grep -F -c -- "$(vercel whoami 2>/dev/null)" docs/superpowers/plans/2026-12-11-landing-page-evidence/d1-deploy-preview.txt || true
```

Open the preview URL in the built-in browser: the page loads, a sample runs, no console errors. If `vercel link` reports that the name `nightround` is taken by someone else, Vercel assigns another name: record the assigned project URL and use it in Steps 3 to 5.

- [ ] **Step 3: Ask the user, then deploy production**

Ask in chat (Vietnamese), one question on its own line: may Claude publish the site to production at the URL from Step 2? Wait for a clear yes. Then:

```bash
bash apps/site/scripts/deploy.sh --prod 2>&1 | sed -E -f apps/site/scripts/mask-vercel.sed | PROOF_DIR="$PWD/docs/superpowers/plans/2026-12-11-landing-page-evidence" bash apps/forge/scripts/save-proof.sh d2-deploy-prod "Production deploy (vercel deploy --prod, masked)"
grep -F -c -- "$(vercel whoami 2>/dev/null)" docs/superpowers/plans/2026-12-11-landing-page-evidence/d2-deploy-prod.txt || true
```

Expected: `0`. Confirm in the Vercel CLI that Analytics and Speed Insights are off (`vercel project ls` shows the project; they are off unless enabled in the dashboard; do not enable them).

- [ ] **Step 4: Check production**

```bash
E="$PWD/docs/superpowers/plans/2026-12-11-landing-page-evidence"
curl -sI https://nightround.vercel.app/ | grep -i -E "^(HTTP|content-security-policy|referrer-policy|permissions-policy|x-content-type-options|strict-transport)" | PROOF_DIR="$E" bash apps/forge/scripts/save-proof.sh e5-headers-prod "Response headers of the production page"
npm run site:lighthouse -- https://nightround.vercel.app/ 2>&1 | PROOF_DIR="$E" bash apps/forge/scripts/save-proof.sh e4-lighthouse-prod "Lighthouse mobile, median of 3, production"
```

Expected: every header present; Lighthouse 100/100/100/100 with LCP at most 1.5 s, CLS 0, TBT at most 50 ms. If production misses a budget the local build met, read the failing audit and fix the page; do not lower a threshold.

If the URL is not `nightround.vercel.app`: set `site` in `astro.config.mjs` and the host in `ALLOWED_HOSTS` (`links.ts`) to the real one, rebuild, rerun `npx vitest run apps/site/test`, and deploy production again (the user's yes from Step 3 covers this redeploy of the same site).

- [ ] **Step 5: Link the site**

README: add one line right after the decision-support note near the top: `**Website:** [nightround.vercel.app](https://nightround.vercel.app) (the rules engine runs in your browser; nothing is sent).` Update `docs/superpowers/plans/2026-12-11-landing-page-evidence/README.md` with the four deploy files.

Ask the user (separate question, own line) whether to set the GitHub repo homepage to the site; on a yes: `gh repo edit duongnq2798/nightround --homepage https://nightround.vercel.app`. The Marketplace listing's "More details" link is changed only when the listing can be edited again after Atlassian's review; note it in the handoff.

- [ ] **Step 6: Commit, PR, handoff**

```bash
git add apps/site README.md docs/superpowers/plans/2026-12-11-landing-page-evidence
git commit -m "feat(site): deploy script, production proof and README link

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push
```

Then add a new newest STATUS line at the top of `.claude/handoff/TAKEOVER.md` (site URL, PR, what is left: listing "More details" link after review), and update the status line in memory `codegeist-2026-project.md`.

---

## Self-review (done while writing)

- **Spec coverage:** goal and readers (copy in Tasks 8 and 9); non-goals (no trackers, cookies, third-party, server, LLM: Tasks 10 and 11 tests); approach (Astro static, one island on intent: Tasks 2 and 8); concept and the five mark states with glyph and word (Tasks 3, 7, 9); page order (Task 9 order test); demo input, processing, output, behaviour (Tasks 5 to 8, Task 11); visual system and contrast (Task 3); code layout (file map; `node:crypto` alias replaced by the `node:` test, ruling 1); images (Task 9); budgets and tests (Tasks 8, 10, 11, 12); deploy and headers (Tasks 10 and 13); risks (sample drift pinned in Task 5; Marketplace switch in `LINKS.marketplace`; time: Task 13 is last and the Forge priorities in TAKEOVER come first).
- **Placeholders:** none; every code step has its code.
- **Type consistency:** `toView`, `DemoView.evidence`, `Block`, `Run`, `renderResult`, `mount`, `watch`, `sweep`, `buildCsp`, `startServer`, `PORT`, `FIGURES`, `CLAIMS`, `LINKS.marketplace` are used with the signatures their tasks define.
- **Review Focus:** five lines, each with its test in the owning task (Tasks 6, 7, 11).
