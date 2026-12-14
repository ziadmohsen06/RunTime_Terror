import { expect, test } from '@playwright/test';
import { addItems, register } from './helpers';

test.describe('Outfits', () => {
  test.beforeEach(async ({ page }) => {
    await register(page);
    await addItems(page, [
      { name: 'Blue shirt', category: 'Tops', color: 'blue' },
      { name: 'Chinos', category: 'Bottoms', color: 'beige' },
      { name: 'White sneakers', category: 'Shoes', color: 'white' },
      { name: 'Wool coat', category: 'Jackets', color: 'grey', season: 'Winter', fabric: 'wool' },
    ]);
    await page.goto('/outfits.html');
  });

  test('suggestions are ranked for an occasion and season', async ({ page }) => {
    await page.locator('[data-occasion="casual"]').click();
    await page.locator('[data-season="summer"]').click();
    await expect(page.locator('#results')).toContainText('Best match');
    await expect(page.locator('#results')).toContainText('Occasion');
  });

  test('Change items on a weak card highlights what pulled the score down', async ({ page }) => {
    await page.locator('[data-occasion="casual"]').click();
    await page.locator('[data-season="summer"]').click();
    // The winter coat makes a 75% Season score, so some card has a "Weakest" badge.
    const weakCard = page.locator('#results .card', { hasText: 'Weakest' }).first();
    await expect(weakCard).toBeVisible();
    await weakCard.getByRole('button', { name: 'Change items' }).click();
    await expect(page.locator('#weakNote')).toBeVisible();
    await expect(page.locator('#weakNoteText')).toContainText('Weakest');
    await expect(page.locator('#itemChoices')).toContainText('Wool coat');

    await page.locator('#weakDismiss').click();
    await expect(page.locator('#weakNote')).toBeHidden();
  });

  test('build your own outfit and find it under Saved', async ({ page }) => {
    await page.locator('#outfitName').fill('Friday at work');
    await page.locator('#itemChoices').getByText('Blue shirt').click();
    await page.locator('#itemChoices').getByText('Chinos').click();
    await page.locator('#saveButton').click();
    await expect(page.locator('#savedOutfits')).toContainText('Friday at work');
  });
});
