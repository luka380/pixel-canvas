import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'shared', include: ['shared/test/**/*.test.ts'] } },
      { test: { name: 'backend', include: ['backend/test/**/*.test.ts'], testTimeout: 20_000, hookTimeout: 30_000 } },
      'frontend/vite.config.ts',
    ],
  },
})
