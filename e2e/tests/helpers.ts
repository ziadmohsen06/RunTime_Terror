import { expect, Page } from '@playwright/test';

let counter = 0;

export const PASSWORD = 'Closet#Secure2026';

// A fresh account for every test, so tests never see each other's data.
export function newEmail(): string {
  counter += 1;
  return `e2e-${Date.now()}-${counter}@example.com`;
}

export async function register(page: Page, name = 'E2E User'): Promise<string> {
  const email = newEmail();
  await page.goto('/login.html');
  await page.locator('#registerTab').click();
  await page.locator('#name').fill(name);
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('#submitButton').click();
  await expect(page).toHaveURL(/items\.html/);
  return email;
}

export interface ItemInput {
  name: string;
  category: string;
  color: string;
  season?: string;
  fabric?: string;
}

// Adds an item through the page's own authFetch (faster than the form; the form has its own test).
export async function addItems(page: Page, items: ItemInput[]): Promise<void> {
  for (const item of items) {
    const status = await page.evaluate(async (body) => {
      const response = await (window as any).authFetch('/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return response.status as number;
    }, { season: 'All Season', fabric: 'cotton', ...item });
    expect(status).toBe(201);
  }
}

export async function api(page: Page, method: string, url: string, body?: unknown) {
  return page.evaluate(
    async ([m, u, b]) => {
      const response = await (window as any).authFetch(u as string, {
        method: m,
        headers: { 'Content-Type': 'application/json' },
        body: b ? JSON.stringify(b) : undefined,
      });
      let json: any = null;
      try { json = await response.json(); } catch { /* no body */ }
      return { status: response.status as number, json };
    },
    [method, url, body] as const
  );
}
