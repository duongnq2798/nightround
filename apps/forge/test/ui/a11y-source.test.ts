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
const queueHtml = readFileSync(
  new URL('../../static/app/queue/index.html', import.meta.url),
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
    for (const page of [html, adminHtml, queueHtml]) {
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

  it('says what to do and offers a retry when the first call fails (every page)', () => {
    // Found live in Task 11: right after a deploy the first call hit an ACK timeout, and the page
    // showed only the bridge's raw message, with no way on but a reload.
    for (const name of ['admin/App.tsx', 'panel/App.tsx', 'queue/App.tsx']) {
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

describe('Health tab source (Plan 6 Task 6)', () => {
  const read = (name: string) =>
    sources.find(({ file }) => file.replaceAll('\\', '/') === name)?.body ?? '';

  it('renders the admin tabs through the shared Tabs and mounts Health on first use', () => {
    const app = read('admin/App.tsx');
    expect(app).toMatch(/<Tabs\b[\s\S]*?idPrefix="nr-admin-tab"/);
    expect(read('shared/Tabs.tsx')).toContain('role="tablist"');
    expect(app).toMatch(/<Health\b/);
    expect(app).toMatch(/role="tabpanel"/);
  });

  it('gives every Health table a hidden caption and column-scoped headers (1.3.1)', () => {
    const health = read('admin/Health.tsx');
    // One Table component draws all four tables; it owns the caption and the headers.
    expect(health.match(/<table\b/g) ?? []).toHaveLength(1);
    expect(
      health.match(/<caption className="nr-sr-only">\{caption\}<\/caption>/g) ?? [],
    ).toHaveLength(1);
    expect(health.match(/<Table\b/g) ?? []).toHaveLength(4);
    expect(health.match(/\bcaption=\{HEALTH\.captions\./g) ?? []).toHaveLength(4);
    expect(health).toMatch(/<th\b[^>]*scope="col"/);
    expect(health).toMatch(/<th scope="row"/);
    expect(health).not.toMatch(/<th>/);
    expect(health).not.toMatch(/as="h1"/);
  });

  it('keeps its copy in health-labels.ts', () => {
    const health = read('admin/Health.tsx');
    expect(health).not.toMatch(/(?<!=)>\s*[A-Za-z][A-Za-z ,.'’:;!?-]*\s*</);
    expect(health).not.toMatch(/\b(?:label|aria-label|title)="[^"]*[A-Za-z]/);
  });
});

describe('Night round page source (Task 8 code audit, design:accessibility-review)', () => {
  const queue = sources.filter(({ file }) => /^queue[\\/]/.test(file));
  const body = (name: string) => queue.find(({ file }) => file.endsWith(name))?.body ?? '';
  const jsx = queue.filter(({ file }) => file.endsWith('.tsx'));

  it('keeps every user-facing string in queue-labels.ts (ruling 6)', () => {
    expect(jsx.length).toBeGreaterThan(4);
    for (const { file, body: text } of jsx) {
      // Text between tags (an arrow's `=>` is not a tag), and the string props a person reads or hears.
      expect(text, file).not.toMatch(/(?<!=)>\s*[A-Za-z][A-Za-z ,.'’:;!?-]*\s*</);
      expect(text, file).not.toMatch(/\b(?:label|aria-label|title|placeholder)="[^"]*[A-Za-z]/);
    }
  });

  it('leaves the page h1 to the Jira header above the app, as the admin page does (Task 11 live review)', () => {
    // Found live in Task 11: Jira titles the queue page "Night round" right above the iframe, so an
    // h1 of the same words inside the app showed the title twice.
    for (const { file, body: text } of jsx) expect(text, file).not.toMatch(/as="h1"/);
  });

  it('shows the not-active state as a notice, not a faint line on an empty page (Task 11 live review)', () => {
    expect(body('App.tsx')).toMatch(/<Notice tone="information">\s*<Text>\{NOT_ACTIVE\}<\/Text>/);
  });

  it('names the request in each finding checkbox and dismiss button (1.3.1, 2.4.6, 4.1.2)', () => {
    expect(body('Findings.tsx')).toMatch(/<Checkbox[^\n]*aria-label=\{CARD\.select\(key\)\}/);
    expect(body('Findings.tsx')).toMatch(/aria-label=\{DISMISS\.buttonFor\(key\)\}/);
  });

  it('moves focus to the reopen question, back on cancel, and to the result after Reopen (2.4.3)', () => {
    const findings = body('Findings.tsx');
    expect(findings).toMatch(/focusNext\.current = 'confirm'/);
    expect(findings).toMatch(/focusNext\.current = 'reopen'/);
    expect(findings).toMatch(/focusNext\.current = 'summary'/);
    expect(findings).toMatch(/className="nr-focus" tabIndex=\{-1\} ref=\{summaryRef\}/);
  });

  it('refocuses the dismiss reason after each refused attempt, once its error is drawn (3.3.1)', () => {
    const findings = body('Findings.tsx');
    expect(findings).toMatch(
      /const refuse = \(message: string\) => \{\s*setProblem\(message\);\s*focusNext\.current = 'reason';\s*setAttempt\(/,
    );
    expect(findings).toMatch(/refuse\(DISMISS\.required\)/);
    expect(findings).toMatch(/refuse\(messageOf\(error\)\)/);
  });

  it('keeps the export status region in the page before the export finishes (4.1.3)', () => {
    expect(body('Findings.tsx')).toMatch(/<div role="status">\s*\{csv\.exported && /);
  });

  it('says progress, finding counts and the end of a round in a status region (4.1.3)', () => {
    const app = body('App.tsx');
    expect(app).toMatch(/role="status" className="nr-sr-only"/);
    expect(app).toMatch(/progressAnnouncement\(announced\.current, now\)/);
  });

  it('gives the sweep a text alternative and keeps its legend out of the reading order (1.1.1)', () => {
    const progress = body('Progress.tsx');
    expect(progress).toMatch(/className="nr-sweep" role="img" aria-label=\{label\}/);
    expect(progress).toMatch(/<Sweep states=\{states\} label=\{sweepLabel\(counts\)\} \/>/);
    expect(progress).toMatch(/className="nr-legend" aria-hidden="true"/);
  });

  it('builds the tabs with the ARIA tabs pattern and arrow keys (2.1.1, 4.1.2)', () => {
    // The tablist lives in shared/Tabs.tsx since Plan 6 Task 6; the page keeps the panels.
    const shared = sources.find(({ file }) => /shared.Tabs\.tsx$/.test(file))?.body ?? '';
    expect(body('App.tsx')).toMatch(/<Tabs\b[^>]*idPrefix="nr-tab"/);
    const app = body('App.tsx') + shared;
    for (const part of [
      'role="tablist"',
      'role="tab"',
      'role="tabpanel"',
      'aria-selected=',
      'aria-controls=',
      "'ArrowRight'",
      "'ArrowLeft'",
      "'Home'",
      "'End'",
    ]) {
      expect(app, part).toContain(part);
    }
  });

  it('keeps every control at least 24 px tall, the tabs included (2.5.8)', () => {
    expect(queueHtml).toMatch(/\.nr-tab \{[^}]*min-height: 32px/);
  });

  it('stops the sweep and arrivals for reduced motion, and moves only transform and opacity', () => {
    const still =
      /@media \(prefers-reduced-motion: reduce\) \{([^}]*)\{ animation: none; \}/.exec(
        queueHtml,
      )?.[1] ?? '';
    const stopped = new Set(still.split(',').map((selector) => selector.trim()));
    const animated = [...queueHtml.matchAll(/([^{}]+)\{ animation: nr-/g)].flatMap(
      ([, selectors]) => (selectors ?? '').split(',').map((selector) => selector.trim()),
    );
    expect(animated.length).toBe(4);
    for (const selector of animated) expect(stopped, selector).toContain(selector);
    const frames = [...queueHtml.matchAll(/@keyframes [a-z-]+ \{([^@]*?)\}\s*\}/g)];
    expect(frames.length).toBeGreaterThanOrEqual(3);
    for (const [, steps] of frames) {
      const properties = [...(steps ?? '').matchAll(/([a-z-]+):/g)].map((m) => m[1]);
      for (const property of properties) expect(['opacity', 'transform']).toContain(property);
    }
  });
});

describe('setup wizard and lot line source (Task 9 code audit, design:accessibility-review)', () => {
  const file = (name: string) =>
    sources.find(({ file: path }) => path.replaceAll('\\', '/') === name)?.body ?? '';
  const app = file('admin/App.tsx');
  const wizard = file('admin/Wizard.tsx');
  const settings = file('admin/Settings.tsx');
  const suggestion = file('panel/Suggestion.tsx');

  it('puts the wizard above the Plan 3 cards and Remove demo data at the bottom', () => {
    expect(app).toMatch(/<Wizard\b/);
    expect(app.indexOf('<Wizard')).toBeLessThan(app.indexOf('<SettingsCard'));
    expect(app.indexOf('<RemoveDemoData')).toBeGreaterThan(app.indexOf('<MeasurementCard'));
  });

  it('shows one gate card per project: the wizard owns the demo project’s', () => {
    expect(app).toMatch(
      /\.filter\(\(key\) => !\(showsDemoGate && key === wizard\.demoProject\.key\)\)/,
    );
  });

  // Review I1: the wizard's step 1 reads the protected list, so a Settings save re-reads it.
  it('re-reads the wizard state after a Settings save', () => {
    expect(app).toMatch(
      /<SettingsCard\s+admin=\{admin\}\s+onSaved=\{\(next\) => \{\s*setAdmin\(next\);\s*void loadWizard\(\);\s*\}\}/,
    );
  });

  // Review minor 1: a load batch rewrites the whole setup record, so device setup waits for it.
  it('keeps Set up devices off while a demo load runs, and says why (3.3.2, 4.1.2)', () => {
    expect(wizard).toMatch(
      /isDisabled=\{loading\}\s+aria-describedby=\{loading \? devicesBlocked : undefined\}/,
    );
    expect(wizard).toMatch(
      /\{loading && \(\s*<Text size="small" color="color\.text\.subtle" id=\{devicesBlocked\}>\s*\{DEVICES_COPY\.blocked\}/,
    );
  });

  // The same race the other way: a batch that starts during a device setup can overwrite it.
  it('keeps Load and Resume off while devices are being set up, and says why', () => {
    const settingUp = wizard.match(
      /isDisabled=\{settingUp\}\s+aria-describedby=\{settingUp \? loadBlocked : undefined\}/g,
    );
    expect(settingUp).toHaveLength(2);
    expect(wizard).toMatch(/const settingUp = devicesRun === 'running';/);
    expect(wizard).toMatch(
      /\{settingUp && \(canLoad \|\| canResume\) && \(\s*<Text size="small" color="color\.text\.subtle" id=\{loadBlocked\}>\s*\{DEMO_COPY\.blocked\}/,
    );
  });

  it('sends "Use an existing project" to a field that exists (2.4.3)', () => {
    expect(wizard).toMatch(/PROJECTS_FIELD = 'nr-projects'/);
    expect(settings).toMatch(/id="nr-projects"/);
  });

  it('gives the load a determinate progress bar with its value in words (4.1.2)', () => {
    for (const part of [
      'role="progressbar"',
      'aria-label={DEMO_COPY.barLabel}',
      'aria-valuemin={0}',
      'aria-valuemax={total}',
      'aria-valuenow={loaded}',
      'aria-valuetext={text}',
    ]) {
      expect(wizard, part).toContain(part);
    }
  });

  it('warns before the page is left mid-load (ruling 3)', () => {
    expect(wizard).toMatch(/addEventListener\('beforeunload', warn\)/);
    expect(wizard).toMatch(/removeEventListener\('beforeunload', warn\)/);
  });

  it('says what finished or moved on in a status region, and each step’s place (4.1.3, 1.3.1)', () => {
    expect(wizard).toMatch(/<div role="status" className="nr-sr-only">\s*\{said\}/);
    expect(wizard).toMatch(/<span className="nr-sr-only">\{stepPosition\(index\)\}<\/span>/);
    expect(wizard).toMatch(/<ol className="nr-steps">/);
  });

  it('moves focus to the step’s state line when its button goes away (2.4.3)', () => {
    expect(wizard).toMatch(/className="nr-focus" tabIndex=\{-1\} ref=\{lineRef\}/);
    expect(wizard).toMatch(/focusStep\.current = index;/);
    expect(wizard).toMatch(/act\('project', 1, /);
    expect(wizard).toMatch(/act\('devices', 3, /);
    expect(wizard).toMatch(/focusStep\.current = 2;/);
    expect(wizard).toMatch(/lines\.current\[step - 1\]\?\.focus\(\)/);
  });

  it('opens the removal confirmation on its safe button, then focuses the answer (2.4.3, 3.3.4)', () => {
    expect(wizard).toMatch(/focusNext\.current = open \? 'keep' : 'trigger'/);
    expect(wizard).toMatch(/\(\{ keep, trigger, answer \}\)\[target\]\.current\?\.focus\(\)/);
    expect(wizard).toMatch(/ref=\{keep\}/);
    expect(wizard).toMatch(/focusNext\.current = 'answer'/);
    expect(wizard).toMatch(/className="nr-focus" tabIndex=\{-1\} ref=\{answer\}/);
  });

  it('names the window radios and ties the threshold error to its field (1.3.1, 3.3.1)', () => {
    expect(settings).toMatch(/<Field label=\{SETTINGS_COPY\.windowLegend\} group>/);
    expect(settings).toMatch(/name="nr-scan-window"/);
    expect(settings).toMatch(/htmlFor="nr-lot-threshold"/);
    expect(settings).toMatch(
      /aria-describedby=\{thresholdError \? errorIdFor\('nr-lot-threshold'\)/,
    );
    expect(settings).toMatch(/isInvalid=\{thresholdError !== null\}/);
  });

  it('links the lot line with router.navigate when the route exists, else plain text (R16)', () => {
    expect(suggestion).toMatch(/nightRoundPath\(context, 'lots'\)/);
    expect(suggestion).toMatch(/router\.navigate\(route\.path\)/);
    expect(suggestion).toMatch(/<span className="nr-sr-only">\{LOT_LINK_HINT\}<\/span>/);
    expect(suggestion).toMatch(/route \? \(/);
  });
});

describe('wizard step 5 (Plan 5 Task 14, keyboard)', () => {
  const wizard =
    sources.find(({ file }) => file.replace(/\\/g, '/') === 'admin/Wizard.tsx')?.body ?? '';

  it('puts the MCP command in a read-only text area a keyboard reaches and selects (2.1.1)', () => {
    const area = wizard.match(/<textarea\b(?:=>|[^>])*>/)?.[0] ?? '';
    expect(area).toMatch(/\bclassName="nr-command"/);
    expect(area).toMatch(/\breadOnly\b/);
    expect(area).toMatch(/\baria-label=\{MCP_COPY\.commandLabel\}/);
    expect(area).toMatch(/\bonFocus=\{\(event\) => event\.currentTarget\.select\(\)\}/);
    expect(area).toMatch(/\bvalue=\{mcpCommand\(state\.mcp\.appId\)\}/);
    expect(wizard).not.toMatch(/<figure className="nr-command"/);
  });

  it('lets the text area wrap to its content instead of scrolling', () => {
    expect(adminHtml).toMatch(/\.nr-command \{[^}]*field-sizing: content;/);
    expect(adminHtml).toMatch(/\.nr-command \{[^}]*resize: none;/);
  });
});
