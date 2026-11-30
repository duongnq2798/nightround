import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// scripts/mask.sh guards every committed proof file (proof.sh and save-proof.sh pipe through it).
const script = fileURLToPath(new URL('../../scripts/mask.sh', import.meta.url));
const mask = (input: string) => {
  const run = spawnSync('bash', [script], { input, encoding: 'utf8' });
  expect(run.status, run.stderr).toBe(0);
  return run.stdout;
};

// Each case starts bash; on Windows under the full suite one start took 7.9 s, past the 5 s default.
describe('mask.sh (the privacy rules for committed proof)', { timeout: 30_000 }, () => {
  it('masks site hostnames, account IDs, emails and cloud IDs', () => {
    const out = mask(
      [
        'https://example-team.atlassian.net/rest/api/3/project/NRT',
        'accountId 712020:0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b',
        'legacy 5b10ac8d82e05b22cc7d4ef5',
        'mail someone.else@example.com',
        'site/0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b',
      ].join('\n'),
    );
    expect(out).toContain('https://<demo-site>/rest/api/3/project/NRT');
    expect(out).toContain('accountId <account-id>');
    expect(out).toContain('legacy <account-id>');
    expect(out).toContain('mail <email>');
    expect(out).toContain('site/<cloud-id>');
  });

  it('masks the person named in a forge whoami line', () => {
    const out = mask('Logged in as Pat Example-Smith (pat@example.com)\n');
    expect(out).toBe('Logged in as <name> (<email>)\n');
  });

  it('leaves masked text as it is, so a file can be masked again', () => {
    const masked = 'Logged in as <name> (<email>)\nAccount ID: <account-id>\n';
    expect(mask(masked)).toBe(masked);
  });
});
