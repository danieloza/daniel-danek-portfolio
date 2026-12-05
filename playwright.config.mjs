import { defineConfig, devices } from '@playwright/test';

const port = process.env.PORT || 8766;
const url = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests', fullyParallel: true, reporter: 'list',
  use: { baseURL: url, screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
    { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
  ],
  webServer: { command: 'node scripts/serve.mjs', url, reuseExistingServer: !process.env.CI },
});
