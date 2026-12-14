import { expect, test } from '@playwright/test';
import { newEmail, PASSWORD, register } from './helpers';

test.describe('Accounts', () => {
  test('a visitor without a token is sent to the login page', async ({ page }) => {
    await page.goto('/items.html');
    await expect(page).toHaveURL(/login\.html/);
  });

  test('register lands on the closet, log out, then log in again', async ({ page }) => {
    const email = await register(page, 'Login Tester');
    await page.getByRole('button', { name: 'Log out' }).first().click();
    await expect(page).toHaveURL(/login\.html/);

    await page.locator('#email').fill(email);
    await page.locator('#password').fill(PASSWORD);
    await page.locator('#submitButton').click();
    await expect(page).toHaveURL(/items\.html/);
  });

  test('a wrong password shows one clear message and stays on the login page', async ({ page }) => {
    const email = await register(page);
    await page.getByRole('button', { name: 'Log out' }).first().click();
    await page.locator('#email').fill(email);
    await page.locator('#password').fill('not-the-password-1');
    await page.locator('#submitButton').click();
    await expect(page).toHaveURL(/login\.html/);
    await expect(page.locator('#formMessage')).not.toBeEmpty();
  });

  test('a short password is refused before anything is sent', async ({ page }) => {
    await page.goto('/login.html');
    await page.locator('#registerTab').click();
    await page.locator('#email').fill(newEmail());
    await page.locator('#password').fill('short');
    await page.locator('#submitButton').click();
    await expect(page).toHaveURL(/login\.html/);
    await expect(page.locator('#passwordError')).toBeVisible();
  });
});
