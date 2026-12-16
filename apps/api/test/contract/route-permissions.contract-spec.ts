import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { RoutesFixtureModule } from '../fixtures/routes/fixture.module.js';
import { testAppConfig } from '../support/app/test-config.js';
import { findRouteViolations } from '../support/contract/route-guardian.js';

async function montar(modulo: unknown): Promise<INestApplication> {
  const ref = await Test.createTestingModule({ imports: [modulo as never] })
    .overrideProvider(APP_CONFIG)
    .useValue(testAppConfig())
    .compile();
  const app = ref.createNestApplication();
  await app.init();
  return app;
}

describe('[RN-PRM-01] todo endpoint declara exatamente uma: permissão, @Authenticated ou @Public', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
  });

  it('detecta rota sem declaração e rota com mais de uma declaração', async () => {
    app = await montar(RoutesFixtureModule);

    expect(findRouteViolations(app)).toEqual([
      { route: 'POST /fixture/sem-declaracao', problem: 'SEM_DECLARACAO' },
      { route: 'GET /fixture/ambigua', problem: 'DECLARACAO_CONFLITANTE' },
      { route: 'GET /fixture/autenticada-e-publica', problem: 'DECLARACAO_CONFLITANTE' },
      { route: 'GET /fixture/autenticada-e-com-permissao', problem: 'DECLARACAO_CONFLITANTE' },
    ]);
  });

  it('nenhuma rota da aplicação fica sem declaração', async () => {
    app = await montar(AppModule);

    expect(findRouteViolations(app)).toEqual([]);
  });
});
