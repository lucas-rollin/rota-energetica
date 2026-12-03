import { defineConfig } from '@playwright/test';

const isCi = Boolean(
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
    ?.CI
);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 2 : 0,
  reporter: isCi ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4321/rota-energetica/',
    channel: isCi ? undefined : 'chrome',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'pnpm preview --port 4321 --host 127.0.0.1',
    url: 'http://localhost:4321/rota-energetica/',
    reuseExistingServer: !isCi,
    timeout: 60_000,
  },
});
