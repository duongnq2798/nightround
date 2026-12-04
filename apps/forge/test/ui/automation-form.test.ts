import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const form = readFileSync(
  new URL('../../src/frontend/automation-config.jsx', import.meta.url),
  'utf8',
);

describe('the Automation config form (R11, S11)', () => {
  it('F13-4: Next submits a UI Kit Form, as the Forge Automation action docs require', () => {
    expect(form).toMatch(
      /import ForgeReconciler, \{[^}]*\bForm\b[^}]*\buseForm\b[^}]*\} from '@forge\/react'/,
    );
    expect(form).toContain('<Form onSubmit={handleSubmit((data) => view.submit(data))}>');
    expect(form).toContain("register('issueKey', {");
    expect(form).toContain('<ErrorMessage>');
  });

  it('keeps the field uncontrolled and saves each change through view.submit', () => {
    expect(form).toMatch(/useForm\(\{\s*defaultValues: \{ issueKey: saved \},?\s*\}\)/);
    expect(form).not.toMatch(/\svalue=\{/);
    expect(form).toContain('const value = event.target.value.trim();');
    expect(form).toContain('if (value) view.submit({ issueKey: value });');
    expect(form).not.toContain('view.submit({ issueKey: event.target.value })');
    expect(form).toContain('ForgeReconciler.render(');
  });

  it('saves the starting value once the context arrives, so keeping the default needs no typing', () => {
    expect(form).toContain("context?.extension?.data?.inputs?.issueKey ?? '{{issue.key}}'");
    expect(form).toMatch(
      /useEffect\(\(\) => \{\s*view\.submit\(\{ issueKey: saved \}\);\s*\}, \[saved\]\);/,
    );
    // The form renders only once the context is there, so its hooks always run (rules of hooks).
    expect(form.indexOf('if (!context) return')).toBeLessThan(form.indexOf('<KeyForm'));
  });

  it('names the smart value the manifest’s output context makes', () => {
    expect(form).toContain('fetchedNightroundComplaint.outcome');
  });
});
