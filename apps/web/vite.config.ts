import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  // The browser tests' build (mode e2e) reads only e2e/.env.e2e: a fake Supabase host, never .env.local's real key.
  ...(mode === 'e2e' ? { envDir: 'e2e' } : {}),
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Google sign-in returns only to http://localhost:5173, so the port must never move.
  // All local addresses: some browsers open "localhost" over IPv4 and others over IPv6.
  server: { port: 5173, strictPort: true, host: true },
  build: {
    rollupOptions: {
      output: {
        // Libraries change far less often than the app, so they are cached by the browser on their own.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('@supabase')) return 'supabase';
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler|@tanstack)\//.test(id)) return 'react';
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    coverage: {
      include: ['src/**'],
      exclude: ['src/**/*.stories.tsx', 'src/**/*.test.{ts,tsx}', 'src/test/**', 'src/**/index.ts', 'src/**/*.d.ts',
        'src/shared/supabase/database.types.ts', 'src/main.tsx'],
      thresholds: { 'src/shared/**': { lines: 75 } },
    },
  },
}));
