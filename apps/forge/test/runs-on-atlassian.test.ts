import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

// The conditions of Atlassian's "Runs on Atlassian" program that the manifest can break:
// no egress, no remote backend or endpoint, no web trigger, no containers.
const manifest = parse(
  readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n'),
) as {
  permissions?: { external?: unknown };
  remotes?: unknown;
  endpoint?: unknown;
  services?: unknown;
  modules: Record<string, unknown>;
};

describe('Runs on Atlassian (spec §14.1)', () => {
  it('declares no egress', () => {
    expect(manifest.permissions?.external).toBeUndefined();
  });

  it('declares no remote and no endpoint', () => {
    expect(manifest.remotes).toBeUndefined();
    expect(manifest.endpoint).toBeUndefined();
    expect(manifest.services).toBeUndefined();
  });

  it('has no web trigger', () => {
    expect(Object.keys(manifest.modules).filter((key) => key.startsWith('webtrigger'))).toEqual([]);
  });

  it('runs its personal data report on a scheduled trigger, not a web trigger', () => {
    const scheduled = manifest.modules.scheduledTrigger as { function: string; interval: string }[];
    expect(scheduled).toEqual([
      { key: 'personal-data-weekly', function: 'personal-data-fn', interval: 'week' },
    ]);
  });

  it('uses only Atlassian-hosted storage and LLM modules', () => {
    expect(Object.keys(manifest.modules)).not.toContain('containers');
  });
});
