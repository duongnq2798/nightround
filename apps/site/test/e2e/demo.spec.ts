import { expect, test } from '@playwright/test';
import { clipInput, toView } from '../../src/demo/adapter.ts';
import samples from '../../src/demo/samples.json' with { type: 'json' };
import { expectAxeClean, watchPage } from './helpers.ts';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
});

test('shows the empty state before the first run, axe clean', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-result]')).toContainText('Pick a sample or paste a message');
  await expectAxeClean(page);
});

for (const [i, s] of samples.entries()) {
  test(`sample ${i + 1} (${s.seedId}) shows the engine's verdict, axe clean`, async ({ page }) => {
    const expected = toView({ summary: s.summary, description: s.description });
    await page.goto('/');
    await page.locator(`[data-sample="${i}"]`).click();
    const heading = page.locator('[data-result-heading]');
    await expect(heading).toHaveText(expected.verdictLabel);
    await expect(heading).toBeFocused();
    await expect(page.locator(`[data-sample="${i}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-live]')).toHaveText(expected.announcement);
    await expect(page.locator('[data-result] [data-sweep]')).toHaveCount(
      expected.segments.flatMap((seg) => seg.blocks.filter((b) => b.kind === 'evidence')).length,
    );
    await expectAxeClean(page);
  });
}

test('pasted text runs, with a negated mention struck through', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-input]').fill('No leak, but the occlusion alarm went off twice.');
  await page.getByRole('button', { name: 'Screen it' }).click();
  await expect(page.locator('[data-result-heading]')).toHaveText('Complaint possible');
  await expect(page.locator('[data-result] s.neg')).toHaveText('leak');
  await expect(page.locator('[data-result] .tag--negated')).toHaveText('Negated');
});

// Review Focus 2: pasted HTML shows as text.
test('pasted HTML is shown as text and never runs', async ({ page }) => {
  const seen = await watchPage(page);
  await page.goto('/');
  await page
    .locator('[data-input]')
    .fill('<img src=x onerror="document.title=1"> the cartridge leaked');
  await page.getByRole('button', { name: 'Screen it' }).click();
  await expect(page.locator('[data-result-heading]')).toBeVisible();
  await expect(page.locator('[data-result] img')).toHaveCount(0);
  await expect(page.locator('[data-result] .ledger')).toContainText('<img src=x');
  expect(await page.title()).not.toBe('1');
  expect(seen.foreign).toEqual([]);
});

test('keeps the text in the browser: no request, no storage, no URL change, no cookie', async ({
  page,
  context,
}) => {
  await page.goto('/');
  // A first run proves the island and every chunk it needs have loaded before we listen.
  await page.locator('[data-sample="0"]').click();
  await expect(page.locator('[data-result-heading]')).toBeVisible();
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  const before = page.url();
  await page.locator('[data-input]').fill('The pump stopped and my glucose went to 320.');
  await page.getByRole('button', { name: 'Screen it' }).click();
  await expect(page.locator('[data-result-heading]')).toBeVisible();
  expect(requests).toEqual([]);
  expect(page.url()).toBe(before);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  expect(await context.cookies()).toEqual([]);
  await page.reload();
  await expect(page.locator('[data-input]')).toHaveValue('');
});

test('asks for text when Screen it is pressed on an empty box', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Screen it' }).click();
  await expect(page.locator('[data-result]')).toContainText('Paste a message first');
  await expect(page.locator('[data-input]')).toBeFocused();
});

test('caps the box at 4,000 characters and still runs', async ({ page }) => {
  await page.goto('/');
  const long = 'The occlusion alarm went off. '.repeat(200);
  await page.locator('[data-input]').fill(long);
  expect((await page.locator('[data-input]').inputValue()).length).toBeLessThanOrEqual(4000);
  await page.getByRole('button', { name: 'Screen it' }).click();
  await expect(page.locator('[data-result-heading]')).toHaveText(
    toView({ description: clipInput(long) }).verdictLabel,
  );
});

test('works from the keyboard alone', async ({ page }) => {
  await page.goto('/');
  let found = false;
  for (let i = 0; i < 20 && !found; i++) {
    await page.keyboard.press('Tab');
    found = await page.evaluate(() => document.activeElement?.getAttribute('data-sample') === '0');
  }
  expect(found).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-result-heading]')).toBeFocused();
  await page.locator('[data-input]').focus();
  await page.keyboard.type('The cartridge leaked twice.');
  await page.keyboard.press('Control+Enter');
  await expect(page.locator('[data-result-heading]')).toBeFocused();
});

test('sweeps with transform only, and fades in 120 ms under reduced motion', async ({ page }) => {
  // Record every animation the sweep starts, so short ones cannot finish before we read them.
  await page.addInitScript(() => {
    const log: { cls: string; keys: string[]; duration: number }[] = [];
    (window as unknown as { __anims: typeof log }).__anims = log;
    const original = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, keyframes, options) {
      const frames = (Array.isArray(keyframes) ? keyframes : []) as Keyframe[];
      const keys = Object.keys(frames[0] ?? {}).filter((k) => k !== 'offset' && k !== 'easing');
      const duration = typeof options === 'number' ? options : Number(options?.duration);
      log.push({ cls: this.className, keys, duration });
      return original.call(this, keyframes, options);
    };
  });
  const recorded = () =>
    page.evaluate(() =>
      (
        window as unknown as { __anims: { cls: string; keys: string[]; duration: number }[] }
      ).__anims.filter((a) => a.cls.split(' ').includes('sweep')),
    );
  await page.goto('/');
  await page.locator('[data-sample="0"]').click();
  await expect(page.locator('[data-result] .sweep').first()).toBeAttached();
  const normal = await recorded();
  expect(normal.length).toBeGreaterThan(0);
  for (const a of normal) expect(a.keys).toEqual(['transform']);

  await page.evaluate(() => {
    (window as unknown as { __anims: unknown[] }).__anims.length = 0;
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('[data-sample="1"]').click();
  await expect(page.locator('[data-result] .sweep').first()).toBeAttached();
  const reduced = await recorded();
  expect(reduced.length).toBeGreaterThan(0);
  for (const a of reduced) {
    expect(a.keys).toEqual(['opacity']);
    expect(a.duration).toBeLessThanOrEqual(120);
  }
});

// Review Focus 1: a click before the island has loaded runs once when it arrives.
test('click before load: the sample runs exactly once when the island arrives', async ({
  page,
}) => {
  let release: () => void = () => {};
  const gate = new Promise<void>((ok) => {
    release = ok;
  });
  let held: () => void = () => {};
  const entered = new Promise<void>((ok) => {
    held = ok;
  });
  await page.route(/\/island\.[^/]+\.js$/, async (route) => {
    held();
    await gate;
    await route.continue();
  });
  await page.goto('/');
  // Pointing at the demo starts the island request; wait until it is really held.
  await page.locator('[data-sample="0"]').hover();
  await entered;
  await page.locator('[data-sample="0"]').click();
  await expect(page.locator('[data-result-heading]')).toHaveCount(0);
  release();
  const first = samples[0];
  if (!first) throw new Error('no samples');
  const expected = toView({ summary: first.summary, description: first.description });
  const heading = page.locator('[data-result-heading]');
  await expect(heading).toHaveCount(1);
  await expect(heading).toHaveText(expected.verdictLabel);
  await expect(heading).toBeFocused();
  await expect(page.locator('[data-sample="0"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(heading).toHaveCount(1);
});

// Review Focus 3: the island fails to load.
test('island fails: shows the error state, keeps the text, and retry recovers', async ({
  page,
}) => {
  const pattern = /\/island\.[^/]+\.js$/;
  await page.route(pattern, (route) => route.abort());
  await page.goto('/');
  await page.locator('[data-input]').fill('The cartridge leaked.');
  await page.getByRole('button', { name: 'Screen it' }).click();
  await expect(page.locator('[data-error-heading]')).toBeFocused();
  await expect(page.locator('[data-error-heading]')).toHaveText('Screening failed');
  await expect(page.locator('[data-result]')).toContainText(
    'Something went wrong while screening this text. Your text is still in the box.',
  );
  await expect(page.locator('[data-input]')).toHaveValue('The cartridge leaked.');
  await expectAxeClean(page);

  await page.unroute(pattern);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('[data-result-heading]')).toHaveCount(1);
  await expect(page.locator('[data-result-heading]')).not.toHaveText('Screening failed');
  await expect(page.locator('[data-error-heading]')).toHaveCount(0);
  await expect(page.locator('[data-input]')).toHaveValue('The cartridge leaked.');
});
