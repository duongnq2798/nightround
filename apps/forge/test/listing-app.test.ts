import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ENTRY_ID = '7d76671e-1b94-44a5-a0b5-78e5950f669b';
const LISTING_ID = 'c289e5e3-73b8-4bb5-a90a-f7df5669caf0';
const manifest = readFileSync(join(__dirname, '..', 'manifest.yml'), 'utf8');
const script = readFileSync(join(__dirname, '..', 'scripts', 'deploy-listing.sh'), 'utf8');

describe('the Marketplace listing app', () => {
  it('the committed manifest always carries the Codegeist entry app ID', () => {
    expect(manifest).toContain(`  id: ari:cloud:ecosystem::app/${ENTRY_ID}\n`);
    expect(manifest).not.toContain(LISTING_ID);
  });

  it('the deploy script swaps only that ID and restores the manifest on exit', () => {
    expect(script).toContain(`entry_id="${ENTRY_ID}"`);
    expect(script).toContain(`listing_id="${LISTING_ID}"`);
    expect(script).toContain('trap restore EXIT');
    expect(script).toContain('git -C "$root" diff --quiet -- "$manifest"');
  });
});
