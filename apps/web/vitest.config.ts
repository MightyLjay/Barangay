import { defineConfig } from 'vitest/config';

// Unit tests for what the app does on the phone: the outbox, connectivity, saved data, wording.
// Screens are covered by the end-to-end tests (e2e/), in a real browser.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'happy-dom',
    setupFiles: ['test/setup.ts'],
  },
});
