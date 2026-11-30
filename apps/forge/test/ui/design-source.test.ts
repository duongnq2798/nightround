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
const determination = sources.find(({ file }) => /Determination\.tsx$/.test(file))?.body ?? '';
const summary = determination.slice(
  determination.indexOf('export function DeterminationSummary'),
  determination.indexOf('function ReadOnlyForm'),
);
const form = determination.slice(determination.indexOf('export function DeterminationForm'));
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

describe('panel design (Task 14 design critique on live screenshots)', () => {
  it('shows the reportability notice before the record lines, where the reviewer looks first', () => {
    expect(summary).toContain('view.reportabilityFlag');
    expect(summary.indexOf('view.reportabilityFlag')).toBeLessThan(summary.indexOf('recorded by'));
  });

  // Final review minor 9: a triage that arrives after the form was filled must not change the hint.
  it('says where the prefilled adverse-event answers came from, as of when the form was filled', () => {
    expect(form).toContain('Adverse event answers are prefilled from');
    expect(form).toMatch(/useState\(\(\) => aePrefillSource\(state\)\)/);
    expect(form.indexOf('Adverse event answers are prefilled from')).toBeLessThan(
      form.indexOf('AE_FIELDS.map'),
    );
  });

  it('lists only the lots that no device line already shows', () => {
    expect(suggestion).toMatch(/lotsBeyondDevices\(triage\.lots, triage\.udis\)/);
  });
});
