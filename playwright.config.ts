import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './frontend/e2e',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  use: { baseURL: 'http://127.0.0.1:8785', trace: 'retain-on-failure' },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } },
    },
    { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
  ],
  webServer: [
    {
      command: 'npm run dev -- --strictPort',
      url: 'http://127.0.0.1:8785',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run preview -- --port 8786 --strictPort',
      url: 'http://127.0.0.1:8786/eco-ansible-dashboard/',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
