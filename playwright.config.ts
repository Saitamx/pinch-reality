import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/e2e', fullyParallel: true, workers: 3, timeout: 30_000, reporter: 'line', outputDir: 'test-results',
  expect: { timeout: 8000, toMatchSnapshot: { maxDiffPixelRatio: .01, threshold: .2 } }, snapshotPathTemplate: 'tests/e2e/capturas/{arg}{ext}',
  use: { channel: 'chrome', baseURL: process.env.APP_URL ?? 'http://localhost:5317', viewport: { width: 1440, height: 900 }, permissions: [], trace: 'off', actionTimeout: 6000, launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] } },
  webServer: [
    { command: 'npm run dev', url: 'http://localhost:5317', reuseExistingServer: true, timeout: 40_000 },
    { command: 'npm run dev:server', url: 'http://127.0.0.1:5318/api/health', reuseExistingServer: true, timeout: 40_000 },
  ],
})
