import { defineConfig } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } })
  .process?.env;
const isCi = Boolean(env?.CI);
const previewPort = Number(env?.PLAYWRIGHT_PORT ?? 4322);
const baseUrl = `http://127.0.0.1:${previewPort}/rota-energetica/`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  workers: isCi ? undefined : 2,
  forbidOnly: isCi,
  retries: isCi ? 2 : 0,
  reporter: isCi ? 'github' : 'list',
  use: {
    baseURL: baseUrl,
    channel: isCi ? undefined : 'chrome',
    trace: 'on-first-retry',
  },
  webServer: {
    command: `pnpm preview --port ${previewPort} --host 127.0.0.1 --ignore-lock`,
    url: baseUrl,
    reuseExistingServer: !isCi,
    timeout: 60_000,
  },
});
