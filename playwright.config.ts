import { defineConfig } from '@playwright/test'

const baseURL = 'http://localhost:5173'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 60_000,
  use: { baseURL, viewport: { width: 1440, height: 1050 } },
  webServer: { command: 'npm run dev -- --port 5173 --strictPort', url: baseURL, reuseExistingServer: !process.env.CI },
})
