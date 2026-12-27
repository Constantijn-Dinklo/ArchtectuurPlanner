import { defineConfig } from 'vitest/config'

// The frontend tests fill the real stores with a small landscape (test/helpers/landscape.ts) and ask the services about
// it. No browser or backend is needed
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
  },
})
