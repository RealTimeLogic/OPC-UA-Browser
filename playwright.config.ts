import { defineConfig, devices } from '@playwright/test';

const browserPort = Number(process.env.OPCUA_BROWSER_PORT ?? 5173);
const browserUrl = `http://localhost:${browserPort}`;

export default defineConfig({
  testDir: './tests',
  globalSetup: './tests/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'list',
  use: {
    baseURL: browserUrl,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'node dev-server.js && sleep 2', // Wait for 5 seconds to ensure the server is ready
    url: browserUrl,
    reuseExistingServer: false,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
