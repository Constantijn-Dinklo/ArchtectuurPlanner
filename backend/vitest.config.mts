import { defineConfig } from 'vitest/config';

// The backend tests call the app in-process over HTTP, against an in-memory MongoDB (test/setup/database.ts).
// No running server, real database or .env is needed
export default defineConfig({
    test: {
        include: ['test/**/*.test.ts'],
        setupFiles: ['test/setup/database.ts'],
        // Read when the app is imported, so they are set before any test file loads
        env: {
            JWT_SECRET: 'test-secret'
        },
        // Starting the in-memory database can take a while, the first time also to download it
        hookTimeout: 120_000
    }
});
