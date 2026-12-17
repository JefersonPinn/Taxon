import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // Em dev, a API fica na mesma origem do front (`/api`), para o cookie de refresh
  // (httpOnly, SameSite=Strict, path /auth) funcionar: o caminho do cookie é reescrito.
  server: {
    proxy: {
      '/api': {
        target: process.env.TAXON_API_URL ?? 'http://localhost:3000',
        rewrite: (path) => path.replace(/^\/api/, ''),
        cookiePathRewrite: { '/auth': '/api/auth' },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/**/*.spec.{ts,tsx}'],
    css: true,
    // Gates do PLANO_DE_TESTES §13.1.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.spec.{ts,tsx}',
        // Entrypoint: só monta o App no DOM.
        'src/main.tsx',
      ],
      thresholds: {
        lines: 85,
        branches: 80,
        'src/features/**': { lines: 80, branches: 75 },
      },
    },
  },
});
