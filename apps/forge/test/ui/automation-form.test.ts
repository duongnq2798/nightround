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

  it('names the smart value the manifest’s output context makes', () => {
    expect(form).toContain('fetchedNightroundComplaint.outcome');
  });
});
