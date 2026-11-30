import { fileURLToPath } from 'node:url';
import type { Alias, ConfigEnv, UserConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import FeatureGates from '../../static/app/src/shared/feature-gates';
import viteConfig from '../../static/app/vite.config';

const SPECIFIER = '@atlaskit/feature-gate-js-client/feature-gates';
const standIn = fileURLToPath(
  new URL('../../static/app/src/shared/feature-gates.ts', import.meta.url),
);

function aliasesFor(mode: string): Alias[] {
  const make = viteConfig as (env: ConfigEnv) => UserConfig;
  const alias = make({ mode, command: 'build' }).resolve?.alias;
  return Array.isArray(alias) ? alias : [];
}

describe('feature-gate stand-in (bundle budget)', () => {
  it('answers every gate the way the real client does when Statsig never starts: false', () => {
    expect(FeatureGates.checkGate('platform_any_gate')).toBe(false);
    expect(FeatureGates.checkGate('')).toBe(false);
  });

  it('replaces the real client in both Custom UI builds, and nothing else', () => {
    for (const mode of ['panel', 'admin']) {
      const hits = aliasesFor(mode).filter(
        (a) => a.find instanceof RegExp && a.find.test(SPECIFIER),
      );
      expect(hits).toHaveLength(1);
      const [hit] = hits as [Alias];
      const find = hit.find as RegExp;
      expect(hit.replacement.replaceAll('\\', '/')).toBe(standIn.replaceAll('\\', '/'));
      expect(find.test('@atlaskit/feature-gate-js-client')).toBe(false);
      expect(find.test(`${SPECIFIER}/x`)).toBe(false);
    }
  });
});
