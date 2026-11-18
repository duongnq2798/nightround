import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { RULES_VERSION } from '@nightround/screening';
import { describe, expect, it } from 'vitest';

/** The sources whose changes change results: lexicon, negation and matching, scoring, prompt. */
const SOURCES = ['lexicon.ts', 'match.ts', 'rules.ts', 'llm.ts'];

describe('RULES_VERSION', () => {
  it('is pinned to the rule sources', () => {
    const text = SOURCES.map((name) =>
      readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n'),
    ).join('');
    const digest = createHash('sha256').update(text).digest('hex');
    // If this fails, bump RULES_VERSION in src/version.ts, then update both values here.
    expect({ version: RULES_VERSION, sources: digest }).toEqual({
      version: '1.0.0',
      sources: 'a1e921958fb45dcd37afc06a46db3ba4f6586ffc6a071041b33462dddfd394ca',
    });
  });
});
