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
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.spec.ts', 'src/**/*.int-spec.ts', 'src/main.ts', 'src/**/*.module.ts'],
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
          include: ['src/**/*.int-spec.ts', 'test/**/*.int-spec.ts'],
          globalSetup: ['./test/support/db/global-setup.ts'],
          pool: 'forks',
          testTimeout: 30000,
          hookTimeout: 60000,
        },
      },
    ],
  },
});
