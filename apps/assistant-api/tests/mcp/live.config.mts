import { defineConfig } from 'vitest/config';

// Deliberately outside normal Vitest and Nx discovery.
export default defineConfig({
  root: import.meta.dirname,
  resolve: { tsconfigPaths: true },
  test: {
    include: ['verify.live.mts'],
    environment: 'node',
    watch: false,
    retry: 0,
  },
});
