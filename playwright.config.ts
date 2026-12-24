import { defineConfig, devices } from '@playwright/test'

/** Every worker starts the built server for itself, with a database of its own in the PostgreSQL of compose.dev.yaml. */
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  workers: 2,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { trace: 'retain-on-failure' },
  projects: [
    // The gestures of fingers need a touch screen.
    { name: 'desktop', testIgnore: 'touch.spec.ts', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 375, height: 740 } } },
  ],
})
