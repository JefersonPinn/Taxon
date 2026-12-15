import js from '@eslint/js';
import vitest from '@vitest/eslint-plugin';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const TEST_FILES = [
  '**/*.spec.{ts,tsx,js}',
  '**/*.prop-spec.ts',
  '**/*.int-spec.ts',
  '**/*.contract-spec.ts',
];

const CONFIG_FILES = ['**/*.config.{ts,js,mjs,cjs}', '**/vite.config.*', '**/vitest.config.*'];

/**
 * Configuração ESLint compartilhada do Taxon (flat config).
 * As regras aqui materializam as proibições do CLAUDE.md §5 e §13.
 *
 * @param {object} options
 * @param {string} options.tsconfigRootDir diretório raiz do pacote (use import.meta.dirname)
 * @param {boolean} [options.decorators] habilita suporte a decorators com metadata (NestJS)
 * @returns {import('eslint').Linter.Config[]}
 */
export function taxon({ tsconfigRootDir, decorators = false }) {
  return [
    {
      ignores: [
        '**/dist/**',
        '**/coverage/**',
        '**/.turbo/**',
        '**/node_modules/**',
        '**/.stryker-tmp/**',
        '**/reports/**',
      ],
    },
    js.configs.recommended,
    ...tseslint.configs.strictTypeChecked,
    ...tseslint.configs.stylisticTypeChecked,
    {
      languageOptions: {
        globals: { ...globals.node },
        parserOptions: {
          projectService: true,
          tsconfigRootDir,
          ...(decorators ? { emitDecoratorMetadata: true, experimentalDecorators: true } : {}),
        },
      },
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/no-non-null-assertion': 'error',
        '@typescript-eslint/no-floating-promises': 'error',
        '@typescript-eslint/no-misused-promises': 'error',
        '@typescript-eslint/switch-exhaustiveness-check': 'error',
        '@typescript-eslint/consistent-type-imports': [
          'error',
          { prefer: 'type-imports', fixStyle: 'separate-type-imports' },
        ],
        '@typescript-eslint/ban-ts-comment': [
          'error',
          { 'ts-expect-error': 'allow-with-description', 'ts-ignore': true },
        ],
        '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
        'no-restricted-exports': [
          'error',
          { restrictDefaultExports: { direct: true, named: true, defaultFrom: true } },
        ],
        'no-restricted-syntax': [
          'error',
          {
            selector: 'TSEnumDeclaration',
            message: 'Use objeto `as const` + tipo derivado em vez de enum (CLAUDE.md §5).',
          },
          {
            selector: 'TSModuleDeclaration[kind="namespace"]',
            message: 'namespace é proibido (CLAUDE.md §5).',
          },
        ],
        '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: decorators }],
        'no-eval': 'error',
        'no-implied-eval': 'error',
        'no-new-func': 'error',
        'no-console': 'error',
        eqeqeq: ['error', 'always'],
      },
    },
    {
      files: ['**/*.{js,cjs,mjs}'],
      ...tseslint.configs.disableTypeChecked,
    },
    {
      files: CONFIG_FILES,
      rules: { 'no-restricted-exports': 'off' },
    },
    {
      files: TEST_FILES,
      plugins: { vitest },
      rules: {
        ...vitest.configs.recommended.rules,
        'vitest/no-focused-tests': 'error',
        'vitest/no-disabled-tests': 'error',
        'vitest/expect-expect': [
          'error',
          { assertFunctionNames: ['expect', 'expect*', 'assertType'] },
        ],
        'vitest/no-commented-out-tests': 'error',
        'vitest/valid-title': 'error',
      },
    },
  ];
}
