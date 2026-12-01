// The parts of the Task 9 WCAG 2.1 AA code audit that the source itself can show, kept as gates.
// Contrast in both Jira themes and keyboard use in the real page are checked live in Task 12.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const src = fileURLToPath(new URL('../../static/app/src', import.meta.url));
const sources = readdirSync(src, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/.test(file))
  .map((file) => ({ file, body: readFileSync(join(src, file), 'utf8') }));
const html = readFileSync(new URL('../../static/app/panel/index.html', import.meta.url), 'utf8');
const adminHtml = readFileSync(
  new URL('../../static/app/admin/index.html', import.meta.url),
  'utf8',
);

/** Opening JSX tags of one component, attributes included (arrow functions skipped; none of ours
 * holds another `>`). */
const tags = (name: string) =>
  sources.flatMap(({ file, body }) =>
    (body.match(new RegExp(`<${name}\\b(?:=>|[^>])*>`, 'g')) ?? []).map((tag) => `${file}: ${tag}`),
  );

describe('panel source (WCAG 2.1 AA, code half)', () => {
  it('ties every field caption to its control or its group (1.3.1, 3.3.2)', () => {
    const fields = tags('Field');
    expect(fields.length).toBeGreaterThan(5);
    for (const field of fields) expect(field).toMatch(/\bhtmlFor=|\bgroup\b/);
  });

  it('sets every heading level on purpose (1.3.1)', () => {
    const headings = tags('Heading');
    expect(headings.length).toBeGreaterThan(2);
    for (const heading of headings) expect(heading).toMatch(/\bas=/);
  });

  it('names every spinner, so a screen reader hears what is loading (1.1.1, 4.1.2)', () => {
    const spinners = tags('Spinner');
    expect(spinners.length).toBeGreaterThan(1);
    for (const spinner of spinners) expect(spinner).toMatch(/\blabel=/);
  });

  it('shows the recorded determination ID in full, in the machine voice (done carries proof)', () => {
    const determination = sources.find(({ file }) => /Determination\.tsx$/.test(file));
    expect(determination?.body).toMatch(/className="nr-mono"[^>]*>\s*\{view\.recordId\}/);
    for (const { file, body } of sources) expect(body, file).not.toMatch(/recordId\.slice\(/);
    expect(html).toMatch(/\.nr-mono\s*\{[^}]*font-family:\s*var\(--ds-font-family-code/);
  });

  it('ties each form error to its field (3.3.1)', () => {
    const determination = sources.find(({ file }) => /Determination\.tsx$/.test(file));
    for (const field of ['outcome', 'quote', 'categories', 'dayZero', 'rationale']) {
      expect(determination?.body, field).toMatch(new RegExp(`error=\\{issue\\('${field}'\\)\\}`));
    }
    const inputs = tags('Textfield').concat(tags('TextArea'));
    for (const input of inputs.filter((tag) => /Determination\.tsx/.test(tag))) {
      expect(input).toMatch(/\baria-describedby=/);
      expect(input).toMatch(/\bisInvalid=/);
    }
  });

  it('wraps every row of controls, so nothing scrolls sideways at 320 px (1.4.10)', () => {
    // Found live in Task 11: the gate's three buttons ran off a 320 px admin page.
    const rows = tags('Inline');
    expect(rows.length).toBeGreaterThan(5);
    for (const row of rows) expect(row).toMatch(/\bshouldWrap\b/);
  });

  it('colours only through ADS tokens, so both Jira themes apply (1.4.3, 1.4.11)', () => {
    for (const { file, body } of sources) {
      expect(body, file).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i);
    }
    for (const page of [html, adminHtml]) {
      const withoutFallbacks = page.replace(/var\(--ds-[a-z0-9-]+,[^)]*\)/g, '');
      expect(withoutFallbacks).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(/i);
    }
  });
});

describe('admin page source (Task 11 live review)', () => {
  const admin = sources.filter(({ file }) => /^admin[\\/]/.test(file));
  const body = (name: string) => admin.find(({ file }) => file.endsWith(name))?.body ?? '';

  it('leaves the page h1 to the Jira header above the app, so the title is not said twice', () => {
    expect(admin.length).toBeGreaterThan(3);
    for (const { file, body: text } of admin) expect(text, file).not.toMatch(/as="h1"/);
    expect(body('Settings.tsx')).toMatch(/as="h2"/);
  });

  it('keeps the page at a readable measure on a wide screen', () => {
    expect(adminHtml).toMatch(/\.nr-page\s*\{[^}]*max-width:\s*\d+rem/);
    expect(body('App.tsx')).toMatch(/className="nr-page"/);
  });

  it('says what to do and offers a retry when the first call fails (both pages)', () => {
    // Found live in Task 11: right after a deploy the first call hit an ACK timeout, and the page
    // showed only the bridge's raw message, with no way on but a reload.
    for (const name of ['admin/App.tsx', 'panel/App.tsx']) {
      const app = sources.find(({ file }) => file.replaceAll('\\', '/') === name)?.body ?? '';
      expect(app, name).toMatch(/<LoadFailed\b[^>]*onRetry=/);
    }
  });

  it('runs the reviewer search on Enter and says why a search cannot run (2.1.1, 3.3.1)', () => {
    const settings = body('Settings.tsx');
    expect(settings).toMatch(/<form\b[^>]*onSubmit=/);
    expect(settings).toMatch(/type="submit"/);
    expect(settings).not.toMatch(/isDisabled=\{query/);
    expect(settings).toMatch(/searchProblem\(/);
  });
});
