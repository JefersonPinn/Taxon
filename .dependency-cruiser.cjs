/**
 * Fronteiras de arquitetura do Taxon (CLAUDE.md §4).
 * Testadas por tools/architecture/test/boundaries.spec.js com fixtures que violam cada regra.
 * @type {import('dependency-cruiser').IConfiguration}
 */
module.exports = {
  forbidden: [
    {
      name: 'sem-ciclos',
      severity: 'error',
      comment: 'Dependências circulares são proibidas.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'domain-sem-framework',
      severity: 'error',
      comment: 'A camada domain é pura: sem NestJS, Drizzle, driver de banco ou I/O.',
      from: { path: 'apps/api/src/modules/[^/]+/domain/' },
      to: { path: '(^|/)(@nestjs|drizzle-orm|pg|bullmq|ioredis|playwright)(/|$)' },
    },
    {
      name: 'domain-isolado',
      severity: 'error',
      comment: 'domain não depende de application, infrastructure nem interface.',
      from: { path: 'apps/api/src/modules/[^/]+/domain/' },
      to: { path: 'apps/api/src/modules/[^/]+/(application|infrastructure|interface)/' },
    },
    {
      name: 'application-sem-infra-interface',
      severity: 'error',
      comment: 'application depende só de domain (e portas); adapters ficam em infrastructure.',
      from: { path: 'apps/api/src/modules/[^/]+/application/' },
      to: { path: 'apps/api/src/modules/[^/]+/(infrastructure|interface)/' },
    },
    {
      name: 'sem-infra-de-outro-modulo',
      severity: 'error',
      comment: 'Módulos conversam por casos de uso exportados ou eventos, nunca pela infra alheia.',
      from: { path: 'apps/api/src/modules/([^/]+)/' },
      to: {
        path: 'apps/api/src/modules/[^/]+/infrastructure/',
        pathNot: 'apps/api/src/modules/$1/',
      },
    },
    {
      name: 'shared-puro',
      severity: 'error',
      comment: 'packages/shared roda no browser e no servidor: sem APIs do Node, React ou Nest.',
      from: { path: 'packages/shared/src/' },
      to: {
        dependencyTypesNot: ['type-only'],
        path: '(^|/)(react|react-dom|@nestjs)(/|$)',
      },
    },
    {
      name: 'shared-puro',
      severity: 'error',
      comment: 'packages/shared roda no browser e no servidor: sem APIs do Node.',
      from: { path: 'packages/shared/src/' },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'web-nao-importa-api',
      severity: 'error',
      comment: 'O frontend fala com a API por HTTP; código compartilhado vive em packages/shared.',
      from: { path: 'apps/web/' },
      to: { path: 'apps/api/' },
    },
    {
      name: 'api-nao-importa-web',
      severity: 'error',
      from: { path: 'apps/api/' },
      to: { path: 'apps/web/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(dist|coverage|node_modules|\\.turbo)/' },
    tsPreCompilationDeps: true,
    combinedDependencies: true,
  },
};
