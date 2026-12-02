import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const deps = readFileSync(new URL('../../src/infra/deps.ts', import.meta.url), 'utf8');

describe('forgeDeps', () => {
  // Plan 4 wired the search, realtime and demo ports to a throwing stand-in until Task 7.
  it('wires every port to a real adapter', () => {
    expect(deps).not.toContain('unwired(');
  });
});
