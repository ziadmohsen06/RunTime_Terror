import { expect, test } from '@playwright/test';
import { addItems, api, register } from './helpers';

test.describe('Laundry and Ironing', () => {
  test('dirty a linen shirt, wash it through every stage, then iron it', async ({ page }) => {
    await register(page);
    await addItems(page, [{ name: 'Linen shirt', category: 'Tops', color: 'white', fabric: 'linen' }]);

    await page.goto('/laundry.html');
    await page.locator('#cleanItems').getByRole('button', { name: 'Mark dirty' }).click();
    // The dirty shirt appears in a suggested load; one click creates it.
    await expect(page.locator('#suggestedLoads')).toContainText('Linen shirt');
    await page.getByRole('button', { name: 'Create this load' }).click();
    // One click runs the whole cycle (washing, drying, done); the page announces when it is finished.
    await page.getByRole('button', { name: 'Start washing' }).click();
    await expect(page.getByText(/is done\. 1 item needs ironing/)).toBeVisible({ timeout: 15_000 });

    // Linen needs ironing, so it is in the Ironing queue and not back in the closet.
    await page.goto('/ironing.html');
    await expect(page.locator('#queue')).toContainText('Linen shirt');
    await expect(page.locator('#queue')).toContainText('230');
    await page.getByRole('button', { name: 'Mark as ironed' }).click();
    await expect(page.locator('#queue')).not.toContainText('Linen shirt');
  });

  test('the Ironing page explains itself when nothing is waiting', async ({ page }) => {
    await register(page);
    await page.goto('/ironing.html');
    await expect(page.getByText('Nothing to iron right now')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to Laundry' })).toBeVisible();
  });

  test('only one load can be washing at a time (409 from the server)', async ({ page }) => {
    await register(page);
    await addItems(page, [
      { name: 'Tee A', category: 'Tops', color: 'white' },
      { name: 'Tee B', category: 'Tops', color: 'black' },
    ]);
    const items = (await api(page, 'GET', '/items')).json as { id: number }[];
    for (const item of items) await api(page, 'POST', `/laundry/items/${item.id}/dirty`);
    const first = await api(page, 'POST', '/laundry/loads', { itemIds: [items[0].id] });
    const second = await api(page, 'POST', '/laundry/loads', { itemIds: [items[1].id] });
    await api(page, 'POST', `/laundry/loads/${first.json.id}/advance`);
    const blocked = await api(page, 'POST', `/laundry/loads/${second.json.id}/advance`);
    expect(blocked.status).toBe(409);
  });
});
