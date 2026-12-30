import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Unit tests for what the app does on the phone: the outbox, connectivity, saved data, wording.
// Screens are covered by the end-to-end tests (e2e/), in a real browser.
export default defineConfig({
  resolve: {
    alias: {
      'virtual:pwa-register/react': fileURLToPath(
        new URL('./test/pwa-register.ts', import.meta.url),
      ),
    },
  },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'happy-dom',
    setupFiles: ['test/setup.ts'],
    // The longest lists take 3 seconds to draw here, and several times that on a busy computer.
    testTimeout: 30_000,
  },
});
