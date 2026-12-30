import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['test/**/*.test.ts'],
        setupFiles: ['test/setup/database.ts'],
        env: {
            JWT_SECRET: 'test-secret'
        },
        // The first time, the in-memory database is downloaded
        hookTimeout: 120_000
    }
});
