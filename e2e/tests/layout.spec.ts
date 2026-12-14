import { expect, test } from '@playwright/test';
import { addItems, register } from './helpers';

const pages = ['items', 'outfits', 'laundry', 'ironing', 'wear-log', 'recurring'];

test.describe('Layout and theme', () => {
  test('no page scrolls sideways on a phone, in light or dark', async ({ page }) => {
    await register(page);
    await addItems(page, [{ name: 'Blue shirt', category: 'Tops', color: 'blue' }]);
    await page.setViewportSize({ width: 390, height: 800 });
    for (const theme of ['light', 'dark']) {
      for (const name of pages) {
        await page.goto(`/${name}.html`);
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        expect(overflow, `${name} (${theme}) overflows by ${overflow}px`).toBeLessThanOrEqual(1);
      }
    }
  });

  test('every page has the sidebar with all six modules', async ({ page }) => {
    await register(page);
    for (const name of pages) {
      await page.goto(`/${name}.html`);
      for (const label of ['Closet', 'Outfits', 'Laundry', 'Ironing', 'Wear log', 'Recurring tasks']) {
        await expect(page.getByRole('link', { name: label }).first()).toBeVisible();
      }
    }
  });

  test('the dark mode switch is remembered after a reload', async ({ page }) => {
    await register(page);
    await page.getByRole('button', { name: /dark mode/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
});
