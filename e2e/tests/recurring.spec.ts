import { expect, test } from '@playwright/test';
import { register } from './helpers';

test.describe('Recurring tasks', () => {
  test('the week is a vertical timeline with all seven days', async ({ page }) => {
    await register(page);
    await page.goto('/recurring.html');
    // With no task at all the page says so; once there is one, the whole week is drawn.
    await expect(page.locator('#occurrences')).toContainText('Nothing due this week');
    await page.locator('#title').fill('Laundry day');
    await page.locator('#addButton').click();
    for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
      await expect(page.locator('#occurrences')).toContainText(day);
    }
  });

  test('add a weekly task, complete it, and read its reminder', async ({ page }) => {
    await register(page);
    await page.goto('/recurring.html');
    await page.locator('#title').fill('Laundry day');
    await page.locator('#dayOfWeek').selectOption({ label: 'Saturday' });
    await page.locator('#addButton').click();
    await expect(page.locator('#formMessage')).toContainText('Laundry day');
    await expect(page.locator('#occurrences')).toContainText('Laundry day');

    await page.getByRole('button', { name: 'Complete' }).first().click();
    await expect(page.locator('#occurrences')).toContainText('Done');

    // Reminders start open when something is unread, which is decided when the page loads.
    await page.reload();
    await expect(page.locator('#remindersToggle')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#reminders')).toContainText('Laundry day');
    await page.getByRole('button', { name: 'Mark read' }).click();
    await expect(page.locator('#unreadCount')).toBeHidden();
  });

  test('the same task twice on one day is refused', async ({ page }) => {
    await register(page);
    await page.goto('/recurring.html');
    for (let i = 0; i < 2; i++) {
      await page.locator('#title').fill('Gym bag');
      await page.locator('#dayOfWeek').selectOption({ label: 'Monday' });
      await page.locator('#addButton').click();
      await page.waitForTimeout(300);
    }
    await expect(page.locator('#formMessage')).toContainText(/already|exists/i);
  });
});
