import { expect, test } from '@playwright/test';
import { addItems, register } from './helpers';

test.describe('Closet', () => {
  test('add an item through the form and see it in the list', async ({ page }) => {
    await register(page);
    await page.locator('#name').fill('Blue shirt');
    await page.locator('#category').selectOption('Tops');
    await page.locator('#color').fill('blue');
    await page.locator('#season').selectOption('All Season');
    await page.locator('#fabric').fill('cotton');
    await page.locator('#addButton').click();
    await expect(page.locator('#itemsList')).toContainText('Blue shirt');
  });

  test('search narrows the list and Clear filters brings everything back', async ({ page }) => {
    await register(page);
    await addItems(page, [
      { name: 'Blue shirt', category: 'Tops', color: 'blue' },
      { name: 'Black jeans', category: 'Bottoms', color: 'black', fabric: 'denim' },
    ]);
    await page.reload();
    await expect(page.locator('#itemsList')).toContainText('Black jeans');

    await page.locator('#searchName').fill('jeans');
    await expect(page.locator('#itemsList')).toContainText('Black jeans');
    await expect(page.locator('#itemsList')).not.toContainText('Blue shirt');

    await page.locator('#clearFilters').click();
    await expect(page.locator('#itemsList')).toContainText('Blue shirt');
  });

  test('edit an item in the pop-up', async ({ page }) => {
    await register(page);
    await addItems(page, [{ name: 'Old name', category: 'Tops', color: 'red' }]);
    await page.reload();
    await page.getByRole('button', { name: 'Edit Old name' }).click();
    await expect(page.locator('#editDialog')).toBeVisible();
    await page.locator('#editName').fill('New name');
    await page.locator('#editSaveButton').click();
    await expect(page.locator('#itemsList')).toContainText('New name');
    await expect(page.locator('#itemsList')).not.toContainText('Old name');
  });

  test('delete is confirmed before the item is removed', async ({ page }) => {
    await register(page);
    await addItems(page, [{ name: 'Doomed', category: 'Tops', color: 'red' }]);
    await page.reload();
    await page.locator('#selectModeButton').click();
    await page.locator('#itemsList').getByText('Doomed').click();
    await page.locator('#deleteSelectedButton').click();
    await expect(page.locator('#confirmBar')).toBeVisible();
    await page.locator('#confirmDeleteButton').click();
    await expect(page.locator('#itemsList')).not.toContainText('Doomed');
  });
});
