// Findings of the Task 12 live design review of the panel that the source itself can show, kept
// as gates. Contrast and keyboard use were checked live; see t12-panel-review.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const src = fileURLToPath(new URL('../../static/app/src', import.meta.url));
const sources = readdirSync(src, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/.test(file))
  .map((file) => ({ file, body: readFileSync(join(src, file), 'utf8') }));
const suggestion = sources.find(({ file }) => /Suggestion\.tsx$/.test(file))?.body ?? '';
const html = readFileSync(new URL('../../static/app/panel/index.html', import.meta.url), 'utf8');

describe('panel design (Task 12 live review)', () => {
  it('never paints a surface with a token that is transparent in both Jira themes', () => {
    // color.background.neutral.subtle is #00000000 in atlassian-light and atlassian-dark: a padded
    // Box on it reads as a misaligned indent, not as a card.
    for (const { file, body } of sources) {
      expect(body, file).not.toMatch(/backgroundColor="color\.background\.neutral\.subtle"/);
    }
  });

  it('draws the triage card on the sunken surface with the notice corner', () => {
    expect(suggestion).toMatch(
      /<div className="nr-card">\s*<Box[^>]*backgroundColor="elevation\.surface\.sunken"/,
    );
    expect(html).toMatch(/\.nr-card\s*\{[^}]*border-radius:\s*var\(--ds-radius-large/);
  });

  it('wraps text without a one-word last line where the browser can', () => {
    expect(html).toMatch(/body\s*\{[^}]*text-wrap:\s*pretty/);
  });
});
