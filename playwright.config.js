import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:5188',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build && node server/index.js',
    env: { HOST: '127.0.0.1', PORT: '5188', DB_FILE: ':memory:' },
    url: 'http://127.0.0.1:5188/',
  },
});
