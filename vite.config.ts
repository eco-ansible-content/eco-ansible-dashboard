import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { existsSync, readFileSync } from 'node:fs';

export default defineConfig(({ command, isPreview }) => ({
  root: 'frontend',
  base: command === 'build' || isPreview ? '/eco-ansible-dashboard/' : '/',
  plugins: [
    react(),
    {
      name: 'local-snapshot',
      configureServer(server) {
        server.middlewares.use('/data/status.json', (_req, res) => {
          const live = new URL('./site/data/status.json', import.meta.url);
          const source = existsSync(live)
            ? live
            : new URL('./fixtures/dashboard.json', import.meta.url);
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          const data = JSON.parse(readFileSync(source, 'utf8'));
          if (!existsSync(live))
            data.preview_notice =
              'Local development fixture — representative saved results, not a current collection.';
          res.end(JSON.stringify(data));
        });
      },
    },
  ],
  build: { outDir: '../dist', emptyOutDir: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
}));
