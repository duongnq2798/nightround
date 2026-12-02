import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const form = readFileSync(
  new URL('../../src/frontend/automation-config.jsx', import.meta.url),
  'utf8',
);

describe('the Automation config form (R11, S11)', () => {
  it('keeps the field uncontrolled and saves each change through view.submit', () => {
    expect(form).toContain('defaultValue={saved}');
    expect(form).not.toMatch(/\svalue=\{/);
    expect(form).toContain('view.submit({ issueKey: event.target.value })');
    expect(form).toContain('ForgeReconciler.render(');
  });

  it('saves the starting value once the context arrives, so keeping the default needs no typing', () => {
    expect(form).toContain("context?.extension?.data?.inputs?.issueKey ?? '{{issue.key}}'");
    expect(form).toMatch(
      /useEffect\(\(\) => \{\s*if \(context\) view\.submit\(\{ issueKey: saved \}\);\s*\}, \[context, saved\]\);/,
    );
    // The hook runs before the loading return, so it is called on every render (rules of hooks).
    expect(form.indexOf('useEffect(')).toBeLessThan(form.indexOf('if (!context) return'));
  });

  it('names the smart value the manifest’s output context makes', () => {
    expect(form).toContain('fetchedNightroundComplaint.outcome');
  });
});
