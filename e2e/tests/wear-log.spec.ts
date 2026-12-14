import { expect, test } from '@playwright/test';
import { addItems, register } from './helpers';

test.describe('Wear log', () => {
  test('pick two items, log them, and see them in the stats', async ({ page }) => {
    await register(page);
    await addItems(page, [
      { name: 'Blue shirt', category: 'Tops', color: 'blue' },
      { name: 'Chinos', category: 'Bottoms', color: 'beige' },
    ]);
    await page.goto('/wear-log.html');

    await expect(page.locator('#selectionBar')).toBeHidden();
    await page.locator('#itemPicker').getByText('Blue shirt').click();
    await page.locator('#itemPicker').getByText('Chinos').click();
    await expect(page.locator('#selectionBar')).toBeVisible();
    await expect(page.locator('#logButton')).toContainText('2');

    await page.locator('#logButton').click();
    await expect(page.locator('#mostWorn')).toContainText('Blue shirt');
    await expect(page.locator('#history')).toContainText('Chinos');
    await expect(page.locator('#selectionBar')).toBeHidden();
  });
});
