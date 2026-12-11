import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const here = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));

function cruiseFixtures() {
  let stdout;
  try {
    stdout = execFileSync(
      process.execPath,
      [
        `${here}node_modules/dependency-cruiser/bin/dependency-cruiser.mjs`,
        'fixtures',
        '--config',
        `${repoRoot}.dependency-cruiser.cjs`,
        '--output-type',
        'json',
      ],
      { cwd: here, encoding: 'utf8' },
    );
  } catch (erro) {
    // depcruise sai com código != 0 quando há violações; o JSON está no stdout.
    stdout = erro.stdout;
  }
  return JSON.parse(stdout).summary.violations;
}

describe('fronteiras de arquitetura (CLAUDE.md §4)', () => {
  let violacoes;

  beforeAll(() => {
    violacoes = cruiseFixtures();
  });

  const violouRegra = (regra, arquivo) =>
    violacoes.some((v) => v.rule.name === regra && v.from.endsWith(arquivo));

  it('domínio não importa framework (NestJS, Drizzle, pg)', () => {
    expect(violouRegra('domain-sem-framework', 'domain/domain-imports-nest.ts')).toBe(true);
  });

  it('domínio não importa outras camadas', () => {
    expect(violouRegra('domain-isolado', 'domain/domain-imports-infra.ts')).toBe(true);
  });

  it('aplicação não importa infraestrutura nem interface', () => {
    expect(
      violouRegra('application-sem-infra-interface', 'application/app-imports-interface.ts'),
    ).toBe(true);
  });

  it('um módulo não importa a infraestrutura de outro módulo', () => {
    expect(violouRegra('sem-infra-de-outro-modulo', 'application/cross-module-infra.ts')).toBe(
      true,
    );
  });

  it('packages/shared não importa APIs do Node', () => {
    expect(violouRegra('shared-puro', 'shared/src/shared-imports-node.ts')).toBe(true);
  });

  it('web não importa código da api', () => {
    expect(violouRegra('web-nao-importa-api', 'web/src/web-imports-api.ts')).toBe(true);
  });

  it('permite a infraestrutura importar o domínio do próprio módulo', () => {
    expect(violacoes.some((v) => v.from.endsWith('allowed-infra-imports-domain.ts'))).toBe(false);
  });
});
