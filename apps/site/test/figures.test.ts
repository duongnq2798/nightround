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

const repoFile = (path: string) =>
  readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
// Digits inside a name such as "p95" are a label, not a figure.
const numbers = (text: string) => text.match(/(?<![A-Za-z\d])\d+(?:\.\d+)?/g) ?? [];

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
      for (const n of numbers(`${f.value} ${f.detail}`))
        expect(allowed, `${f.id}: ${n}`).toContain(n);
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
