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
  it('shows the reporting clocks before the record lines, where the reviewer looks first', () => {
    expect(summary).toContain('view.reportabilityFlag');
    expect(summary.indexOf('view.reportabilityFlag')).toBeLessThan(summary.indexOf('recorded by'));
    // Spec 2026-12-11: the clocks section replaced the "Reportability assessment needed" banner.
    expect(summary.indexOf('<ReportingClocks')).toBeGreaterThan(-1);
    expect(summary.indexOf('<ReportingClocks')).toBeLessThan(summary.indexOf('recorded by'));
    for (const { file, body } of sources) {
      expect(body, file).not.toContain('Reportability assessment needed');
    }
  });

  it('ties each Record reportability error to its field (3.3.1)', () => {
    const reporting = sources.find(({ file }) => /Reporting\.tsx$/.test(file))?.body ?? '';
    for (const field of ['outcome', 'reportedOn', 'reference', 'rationale']) {
      expect(reporting, field).toMatch(new RegExp(`error=\\{issue\\('${field}'\\)\\}`));
    }
    expect(reporting).toContain('{REPORTING.lead}');
  });

  // Fix round 2, N3: the confirm step keeps keyboard focus where the person is (WCAG 2.4.3), and a
  // refused write is said where they look.
  it('moves focus through the confirm step and says a refused write inside it', () => {
    const reporting =
      sources.find(({ file }) => /panel[\\/]Reporting\.tsx$/.test(file))?.body ?? '';
    const app = sources.find(({ file }) => /panel[\\/]App\.tsx$/.test(file))?.body ?? '';
    // Opening the confirm notice focuses its heading.
    expect(reporting).toContain('headingRef={confirmHeading}');
    expect(reporting).toMatch(/if \(review\) \{\s*focusTarget\(confirmHeading\.current\)/);
    // Back to the form focuses its first control: the chosen outcome.
    expect(reporting).toContain("querySelector<HTMLInputElement>('input:checked, input')");
    // A recorded decision takes focus on its line.
    expect(reporting).toContain('focusTarget(lineRefs.current[recorded]');
    // A refused write shows inside the confirm notice, as an alert.
    expect(reporting).toMatch(/role="alert"[\s\S]*REPORTING\.notRecorded\(failure\)/);
    // The confirm summary lists every field it will keep.
    expect(reporting).toContain('confirmLines(review).map(');
    // The panel's general error is not where a refused decision goes, and focus is not sent to the
    // determination record after one.
    expect(app).not.toMatch(/key === 'recordReportability'/);
    expect(app).toContain("call<PanelState>('recordReportability'");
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

describe('Night round page design (Task 8)', () => {
  const queue = (name: string) =>
    sources.find(({ file }) => file.replaceAll('\\', '/') === `queue/${name}`)?.body ?? '';
  const findings = queue('Findings.tsx');
  const progress = queue('Progress.tsx');
  const queueHtml = readFileSync(
    new URL('../../static/app/queue/index.html', import.meta.url),
    'utf8',
  );

  it('splits the held harm mentions on finding.held alone and lists them after the complaints (ruling 1)', () => {
    expect(findings).toMatch(/findings\.filter\(\(finding\) => !finding\.held\)/);
    expect(findings).toMatch(/findings\.filter\(\(finding\) => finding\.held\)/);
    expect(findings.indexOf('id="nr-group-complaints"')).toBeGreaterThan(0);
    expect(findings.indexOf('id="nr-group-held"')).toBeGreaterThan(
      findings.indexOf('id="nr-group-complaints"'),
    );
    // The held group is not an error: no danger or warning tone on it.
    const held = findings.slice(findings.indexOf('id="nr-group-held"'));
    expect(held.slice(0, 400)).not.toMatch(/tone="(?:error|warning)"|appearance="removed"/);
  });

  it('uses no SectionMessage on the page (ruling 4: the house Notice instead)', () => {
    for (const { file, body } of sources) {
      if (!file.replaceAll('\\', '/').startsWith('queue/')) continue;
      expect(body, file).not.toMatch(/@atlaskit\/section-message/);
    }
  });

  it('draws the round card on the sunken surface the sweep colours were checked against', () => {
    expect(queue('sweep.ts')).toMatch(/SWEEP_SURFACE = 'elevation\.surface\.sunken'/);
    expect(progress).toMatch(
      /className="nr-card nr-focus"[\s\S]*?<Box padding="space\.200" backgroundColor="elevation\.surface\.sunken">/,
    );
    expect(queueHtml).toMatch(/\.nr-card\s*\{[^}]*border-radius:\s*var\(--ds-radius-large/);
  });

  it('plays each sweep change in MARK_MS, within 300 ms with the wave (ruling 3)', () => {
    const markMs = Number(/MARK_MS = (\d+)/.exec(queue('sweep.ts'))?.[1]);
    const staggerMs = Number(/STAGGER_MS = (\d+)/.exec(queue('sweep.ts'))?.[1]);
    expect(markMs + staggerMs).toBeLessThanOrEqual(300);
    const rules = [...queueHtml.matchAll(/\.nr-fresh[^{]*\{ animation: nr-[a-z]+ (\d+)ms /g)];
    expect(rules.length).toBe(2);
    for (const [, ms] of rules) expect(Number(ms)).toBe(markMs);
    expect(queueHtml).not.toMatch(/infinite/);
  });

  it('wraps text without a one-word last line where the browser can', () => {
    expect(queueHtml).toMatch(/body\s*\{[^}]*text-wrap:\s*pretty/);
  });

  it('paints no colour of its own: ADS tokens, with a hex only as a var() fallback', () => {
    const css = /<style>([\s\S]*)<\/style>/.exec(queueHtml)?.[1] ?? '';
    const bare = css.replace(/var\(--ds-[a-z0-9-]+,[^()]*(?:\([^()]*\)[^()]*)*\)/g, '');
    expect(bare).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  });
});
