import { defineConfig } from '@playwright/test';
import os from 'os';
import path from 'path';

// The tests start the real server (the built backend, which also serves /frontend) on their own port
// with a throw-away SQLite file, so they never touch your normal closet.sqlite.
const port = Number(process.env.E2E_PORT ?? 3200);
const baseURL = `http://localhost:${port}`;
const databasePath = path.join(os.tmpdir(), `dolaby-e2e-${process.pid}.sqlite`);

// Browser: by default the Chrome installed on the machine (no download needed).
//   CHROME_PATH=/path/to/chrome   use that executable instead
//   PW_BUNDLED=1                  use Playwright's own Chromium (run `npx playwright install chromium` first)
const browser = process.env.CHROME_PATH
  ? { launchOptions: { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } }
  : process.env.PW_BUNDLED
    ? {}
    : { channel: 'chrome' as const };

export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  // One shared server and one SQLite file: every test registers its own user, so they do not collide,
  // but running files one after another keeps the output easy to read.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure', ...browser },
  webServer: {
    command: 'node ../backend/dist/src/server.js',
    url: `${baseURL}/health`,
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      PORT: String(port),
      JWT_SECRET: 'e2e-secret-for-playwright-only-0123456789',
      DATABASE_PATH: databasePath,
      ENABLE_DEMO_ROUTES: 'false',
    },
  },
});
