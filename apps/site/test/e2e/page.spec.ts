import { expect, test } from '@playwright/test';
import { expectAxeClean, expectNoHorizontalScroll, WIDTHS, watchPage } from './helpers.ts';

for (const size of WIDTHS) {
  test.describe(`at ${size.width} x ${size.height}`, () => {
    test.use({ viewport: size });

    test('loads clean: no foreign request, no console error, no horizontal scroll, axe clean', async ({
      page,
    }) => {
      const seen = await watchPage(page);
      await page.goto('/');
      await expectNoHorizontalScroll(page);
      await expectAxeClean(page);
      await page.screenshot({ path: `test-results/screens/s-${size.width}.png`, fullPage: true });
      expect(seen.foreign).toEqual([]);
      expect(seen.errors).toEqual([]);
    });

    test('keeps every focused element visible and out from under the sticky header', async ({
      page,
    }) => {
      await page.goto('/');
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press('Tab');
        const state = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          const header = document.querySelector('.site-header');
          if (!el || el === document.body || !header) return null;
          const inHeader =
            header.contains(el) || el.closest('.proof') !== null || el.classList.contains('skip');
          return {
            inHeader,
            top: el.getBoundingClientRect().top,
            headerBottom: header.getBoundingClientRect().bottom,
            outline: getComputedStyle(el).outlineStyle,
          };
        });
        if (!state) continue;
        expect(state.outline).not.toBe('none');
        if (!state.inHeader) expect(state.top).toBeGreaterThanOrEqual(state.headerBottom - 1);
      }
    });
  });
}

test.describe('first viewport', () => {
  for (const size of [WIDTHS[0], WIDTHS[2]]) {
    test(`shows the demo and its Screen it button at ${size.width} x ${size.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await page.goto('/');
      const button = page.getByRole('button', { name: 'Screen it' });
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(size.height);
      await expect(page.getByRole('heading', { name: 'Try the rules engine' })).toBeInViewport();
    });
  }
});

test('loads no engine before intent, then loads it on pointer', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', (r) => {
    if (r.resourceType() === 'script') scripts.push(r.url());
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(scripts.some((u) => /\/island\./.test(u))).toBe(false);
  await page.locator('[data-demo]').hover();
  await expect.poll(() => scripts.some((u) => /\/island\./.test(u))).toBe(true);
});

test('links every figure to its source', async ({ page }) => {
  await page.goto('/');
  const rows = page.locator('[data-figure]');
  await expect(rows).toHaveCount(4);
  for (const row of await rows.all()) {
    await expect(row.locator('a[href^="https://github.com/"]').first()).toBeVisible();
  }
});

// Review Focus 5: a long unbroken token wraps at 390 px.
test('long token: a pasted unbroken string does not scroll the page sideways at 390 px', async ({
  page,
}) => {
  await page.setViewportSize(WIDTHS[0]);
  await page.goto('/');
  await page
    .locator('[data-input]')
    .fill(`(01)09520000123451(17)270630(10)${'A'.repeat(300)} the pump leaked`);
  await page.getByRole('button', { name: 'Screen it' }).click();
  await expect(page.locator('[data-result-heading]')).toBeFocused();
  await expectNoHorizontalScroll(page);
});
