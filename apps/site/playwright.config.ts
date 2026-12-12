import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'test/e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  outputDir: 'test-results',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:4322' },
  webServer: {
    command: 'node scripts/serve.ts',
    url: 'http://127.0.0.1:4322/',
    reuseExistingServer: false,
  },
});
