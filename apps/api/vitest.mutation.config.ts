import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Só os testes unitários do domínio (escopo do Stryker, PLANO_DE_TESTES §13.2): sem banco, sem globalSetup.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: { include: ['src/modules/*/domain/**/*.spec.ts'] },
});
