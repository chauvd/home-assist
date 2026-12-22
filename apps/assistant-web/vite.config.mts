/// <reference types='vitest' />
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';

// Preserve the loopback Host header for same-origin browser authentication.
const proxy = {
  '^/api/browser/(lights|phrases)$': {
    target: process.env.DEV_LIGHTS_PROXY ?? 'http://127.0.0.1:3100',
    changeOrigin: false,
  },
  '/api': {
    target: process.env.DEV_API_PROXY ?? 'http://127.0.0.1:3000',
    changeOrigin: false,
  },
};

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/assistant-web',
  server: {
    port: 4200,
    fs: {
      allow: [
        import.meta.dirname,
        fileURLToPath(
          new URL('../../libs/shared/contracts/src', import.meta.url),
        ),
        fileURLToPath(new URL('../../node_modules', import.meta.url)),
      ],
    },
    host: 'localhost',
    proxy,
  },
  preview: {
    proxy,
    port: 4300,
    host: 'localhost',
  },
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [react(), nxReadySignal()],
  // Uncomment this if you are using workers.
  // worker: {
  //  plugins: [],
  // },
  build: {
    outDir: '../../dist/apps/assistant-web',
    emptyOutDir: true,
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },
  test: {
    name: 'assistant-web',
    watch: false,
    globals: true,
    environment: 'jsdom',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../coverage/apps/assistant-web',
      provider: 'v8' as const,
    },
  },
}));
