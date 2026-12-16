import { fileURLToPath } from 'node:url';
import swc from 'unplugin-swc';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

// .env local para o processo principal (globalSetup) e workers; variáveis já definidas (CI) prevalecem.
const env = { ...loadEnv('test', repoRoot, ''), ...process.env };
Object.assign(process.env, env);

export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    env,
    // Gates do PLANO_DE_TESTES §13.1, medidos sobre unit + integração juntos.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.spec.ts',
        'src/**/*.int-spec.ts',
        // Entrypoints de processo: só compõem e chamam funções testadas.
        'src/main.ts',
        'src/**/*-cli.ts',
        // Módulos Nest de pura composição.
        'src/**/*.module.ts',
        // Schema Drizzle é declarativo; validado pelos guardiões de banco e pelo RN-DB-01.
        'src/core/db/schema/**',
      ],
      thresholds: {
        lines: 85,
        branches: 80,
        'src/core/**': { lines: 90, branches: 85 },
        'src/modules/*/domain/**': { lines: 95, branches: 90 },
        'src/modules/*/application/**': { lines: 90, branches: 85 },
      },
    },
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.spec.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['src/**/*.int-spec.ts', 'test/**/*.int-spec.ts', 'test/**/*.contract-spec.ts'],
          globalSetup: ['./test/support/db/global-setup.ts'],
          pool: 'forks',
          testTimeout: 30000,
          hookTimeout: 60000,
        },
      },
    ],
  },
});
