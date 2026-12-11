import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';
import { taxon } from '../index.js';

async function lint(code, filePath, options = {}) {
  const eslint = new ESLint({
    cwd: import.meta.dirname,
    overrideConfigFile: true,
    overrideConfig: taxon({ tsconfigRootDir: import.meta.dirname, ...options }),
  });
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.map((m) => m.ruleId);
}

describe('regras de lint do Taxon', () => {
  it('bloqueia it.only comitado em teste', async () => {
    const regras = await lint(
      "import { it, expect } from 'vitest';\nit.only('x', () => { expect(1).toBe(1); });\n",
      'fixtures/exemplo.spec.ts',
    );
    expect(regras).toContain('vitest/no-focused-tests');
  });

  it('bloqueia it.skip comitado em teste', async () => {
    const regras = await lint(
      "import { it, expect } from 'vitest';\nit.skip('x', () => { expect(1).toBe(1); });\n",
      'fixtures/exemplo.spec.ts',
    );
    expect(regras).toContain('vitest/no-disabled-tests');
  });

  it('bloqueia teste sem expect', async () => {
    const regras = await lint(
      "import { it } from 'vitest';\nit('x', () => { const a = 1; void a; });\n",
      'fixtures/exemplo.spec.ts',
    );
    expect(regras).toContain('vitest/expect-expect');
  });

  it('aceita expectTypeOf como asserção (testes de tipo)', async () => {
    const regras = await lint(
      "import { it, expectTypeOf } from 'vitest';\nit('x', () => { expectTypeOf<1>().toEqualTypeOf<1>(); });\n",
      'fixtures/exemplo.spec.ts',
    );
    expect(regras).not.toContain('vitest/expect-expect');
  });

  it('aceita helpers de asserção nomeados expect* (ex.: expectDbError)', async () => {
    const regras = await lint(
      "import { it } from 'vitest';\ndeclare function expectDbError(p: Promise<unknown>): Promise<void>;\nit('x', async () => { await expectDbError(Promise.resolve()); });\n",
      'fixtures/exemplo.spec.ts',
    );
    expect(regras).not.toContain('vitest/expect-expect');
  });

  it('bloqueia uso de any', async () => {
    const regras = await lint('export const valor: any = 1;\n', 'fixtures/exemplo.ts');
    expect(regras).toContain('@typescript-eslint/no-explicit-any');
  });

  it('bloqueia non-null assertion', async () => {
    const regras = await lint(
      'export function f(x: string | undefined): string { return x!; }\n',
      'fixtures/exemplo.ts',
    );
    expect(regras).toContain('@typescript-eslint/no-non-null-assertion');
  });

  it('bloqueia default export', async () => {
    const regras = await lint('const a = 1;\nexport default a;\n', 'fixtures/exemplo.ts');
    expect(regras).toContain('no-restricted-exports');
  });

  it('bloqueia enum do TypeScript', async () => {
    const regras = await lint("export enum Status { A = 'A' }\n", 'fixtures/exemplo.ts');
    expect(regras).toContain('no-restricted-syntax');
  });

  it('bloqueia promise solta', async () => {
    const regras = await lint(
      'async function f(): Promise<void> {}\nexport function g(): void { f(); }\n',
      'fixtures/exemplo.ts',
    );
    expect(regras).toContain('@typescript-eslint/no-floating-promises');
  });

  it('com decorators, aceita classe vazia decorada (módulo NestJS)', async () => {
    const regras = await lint(
      'function Module(_: object) { return (_t: unknown) => undefined; }\n@Module({})\nexport class AppModule {}\n',
      'fixtures/exemplo.ts',
      { decorators: true },
    );
    expect(regras).not.toContain('@typescript-eslint/no-extraneous-class');
  });

  it('com decorators, ainda bloqueia classe vazia sem decorator', async () => {
    const regras = await lint('export class Vazia {}\n', 'fixtures/exemplo.ts', {
      decorators: true,
    });
    expect(regras).toContain('@typescript-eslint/no-extraneous-class');
  });

  it('aceita código que segue as convenções', async () => {
    const regras = await lint(
      'export function soma(a: number, b: number): number {\n  return a + b;\n}\n',
      'fixtures/exemplo.ts',
    );
    expect(regras).toEqual([]);
  });
});
