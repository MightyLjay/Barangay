import { defineConfig, devices } from '@playwright/test';
import { ADMIN, API_PORT, DEMO_API_PORT, DEMO_WEB_PORT, RESPONDER, WEB_PORT } from './e2e/accounts';

/**
 * End-to-end tests: a real browser against the real API and a real (in-memory) Postgres, through
 * the production build of the web app with its service worker. Nothing is mocked.
 *
 * Locally the tests drive the Chrome already installed on the computer, so nothing extra is
 * downloaded; CI installs Playwright's own Chromium. Run with `npm run test:e2e`.
 */
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'e2e',
  // One shared database: run one test at a time so no test sees another's half-done work.
  workers: 1,
  fullyParallel: false,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // `github` names each failed test on the run's own page, readable without signing in.
  reporter: CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    channel: CI ? undefined : 'chrome',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
      // The end of the file name, not just the word: the folder's own path may contain it.
      testIgnore: /demo\.spec\.ts$/,
    },
    // Residents use phones: the resident journeys run again on a phone-sized, touch screen.
    {
      name: 'phone',
      use: { ...devices['Pixel 7'] },
      testMatch: /(resident|offline)\.spec\.ts$/,
    },
    {
      name: 'demo',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        baseURL: `http://localhost:${DEMO_WEB_PORT}`,
      },
      testMatch: /demo\.spec\.ts$/,
    },
  ],
  webServer: [
    {
      // Development mode creates the demo organization; memory:// gives every run a clean database.
      command: 'npx tsx src/server.ts',
      cwd: 'apps/api',
      port: API_PORT,
      reuseExistingServer: !CI,
      timeout: 180_000,
      env: {
        NODE_ENV: 'development',
        PORT: String(API_PORT),
        DATABASE_URL: '',
        PGLITE_DIR: 'memory://',
        DEFAULT_ORG_SLUG: 'demo',
        SMS_PROVIDER: 'console',
        SMS_BULK_PROVIDER: 'console',
        SEED_ADMIN_EMAIL: ADMIN.email,
        SEED_ADMIN_PASSWORD: ADMIN.password,
        SEED_RESPONDER_EMAIL: RESPONDER.email,
        SEED_RESPONDER_PASSWORD: RESPONDER.password,
      },
    },
    {
      // The production build, as residents get it: service worker, offline cache, strict CSP.
      // Built into its own folder so it never replaces `dist`, and --bypass-lock lets it run next
      // to another preview of this project (Vite allows one per project otherwise).
      command: `npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port ${WEB_PORT} --strictPort --bypass-lock`,
      cwd: 'apps/web',
      port: WEB_PORT,
      reuseExistingServer: !CI,
      timeout: 180_000,
      env: { API_PROXY_TARGET: `http://localhost:${API_PORT}`, VITE_API_URL: '' },
    },
    {
      command: 'npx tsx src/server.ts',
      cwd: 'apps/api',
      port: DEMO_API_PORT,
      reuseExistingServer: !CI,
      timeout: 180_000,
      env: {
        NODE_ENV: 'development',
        DEMO_MODE: 'true',
        PORT: String(DEMO_API_PORT),
        DATABASE_URL: '',
        PGLITE_DIR: 'memory://',
        DEFAULT_ORG_SLUG: 'demo',
        SMS_PROVIDER: 'console',
        SMS_BULK_PROVIDER: 'console',
      },
    },
    {
      command: `npx vite build --outDir dist-e2e-demo && npx vite preview --outDir dist-e2e-demo --port ${DEMO_WEB_PORT} --strictPort --bypass-lock`,
      cwd: 'apps/web',
      port: DEMO_WEB_PORT,
      reuseExistingServer: !CI,
      timeout: 180_000,
      env: {
        API_PROXY_TARGET: `http://localhost:${DEMO_API_PORT}`,
        VITE_API_URL: '',
        VITE_SHOWCASE: 'true',
      },
    },
  ],
});
