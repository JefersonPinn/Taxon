import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { AuthModule } from '../../src/core/auth/auth.module.js';
import { StepUpTokenService } from '../../src/core/auth/step-up-token.service.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { CoreModule } from '../../src/core/core.module.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { AuthFixtureModule } from '../fixtures/routes/auth-fixture.module.js';
import { testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

interface Assinante {
  readonly tenant: string;
  readonly userId: string;
  readonly membershipId: string;
}

describe('[RN-PRM-07] assinatura exige credencial profissional ativa e verificada', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;

  /** Usuário com `report.sign` em escopo TENANT e MFA, ainda sem credencial. */
  async function assinante(tenant?: string): Promise<Assinante> {
    const t = tenant ?? (await f.tenant());
    const membershipId = await f.membership(t);
    const { rows } = await db.owner.query<{ user_id: string }>(
      'UPDATE users SET mfa_enabled = true WHERE id = (SELECT user_id FROM memberships WHERE id = $1) RETURNING id AS user_id',
      [membershipId],
    );
    const perfil = await f.accessProfile(t, 'LAB');
    await f.grantPermission(t, perfil, 'report.sign');
    await f.assignProfile(t, membershipId, perfil, { scope_type: 'TENANT' });
    return { tenant: t, userId: rows[0]?.user_id ?? '', membershipId };
  }

  async function assinar(a: Assinante): Promise<request.Response> {
    const token = await app
      .get(AccessTokenService)
      .issue({ userId: a.userId, tenantId: a.tenant, membershipId: a.membershipId });
    const stepUp = await app.get(StepUpTokenService).issue(a);
    return await request(app.getHttpServer())
      .get('/fx/assinatura')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Step-Up-Token', stepUp);
  }

  /** Data de hoje no fuso do laboratório, deslocada em dias. */
  async function diaDoLaboratorio(tenant: string, deslocamento: number): Promise<string> {
    const { rows } = await db.owner.query<{ dia: string }>(
      `SELECT ((now() AT TIME ZONE timezone)::date + $2::int)::text AS dia
         FROM tenants WHERE id = $1`,
      [tenant, deslocamento],
    );
    return rows[0]?.dia ?? '';
  }

  const recusada = (resposta: request.Response) => ({
    status: resposta.status,
    code: (resposta.body as { code?: string }).code,
  });

  beforeAll(async () => {
    db = await createTestDatabase();
    await syncPermissions(db.owner);
    f = new DbFixtures(db.owner);
    const ref = await Test.createTestingModule({
      imports: [CoreModule, AuthModule, AuthFixtureModule],
    })
      .overrideProvider(APP_CONFIG)
      .useValue(testAppConfig(db.name))
      .compile();
    app = ref.createNestApplication<INestApplication<Server>>();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await db.drop();
  });

  it('sem credencial cadastrada, recebe 403 CREDENTIAL_REQUIRED', async () => {
    const a = await assinante();

    expect(recusada(await assinar(a))).toEqual({ status: 403, code: 'CREDENTIAL_REQUIRED' });
  });

  it('com credencial verificada e sem data de validade, assina', async () => {
    const a = await assinante();
    await f.credential(a.tenant, a.userId);

    expect((await assinar(a)).status).toBe(200);
  });

  it.each(['PENDENTE', 'SUSPENSA', 'EXPIRADA'])(
    'credencial com status %s é recusada',
    async (status) => {
      const a = await assinante();
      await f.credential(a.tenant, a.userId, { status });

      expect(recusada(await assinar(a))).toEqual({ status: 403, code: 'CREDENTIAL_REQUIRED' });
    },
  );

  it('credencial verificada vale até o fim do último dia de validade, no fuso do laboratório', async () => {
    const vigente = await assinante();
    await f.credential(vigente.tenant, vigente.userId, {
      valid_until: await diaDoLaboratorio(vigente.tenant, 0),
    });
    const vencida = await assinante();
    await f.credential(vencida.tenant, vencida.userId, {
      valid_until: await diaDoLaboratorio(vencida.tenant, -1),
    });

    expect((await assinar(vigente)).status).toBe(200);
    expect(recusada(await assinar(vencida))).toEqual({ status: 403, code: 'CREDENTIAL_REQUIRED' });
  });

  it('basta uma credencial válida entre várias', async () => {
    const a = await assinante();
    await f.credential(a.tenant, a.userId, { status: 'SUSPENSA' });
    await f.credential(a.tenant, a.userId);

    expect((await assinar(a)).status).toBe(200);
  });

  it('credencial do mesmo usuário em outro laboratório não vale', async () => {
    const a = await assinante();
    await f.credential(await f.tenant(), a.userId);

    expect(recusada(await assinar(a))).toEqual({ status: 403, code: 'CREDENTIAL_REQUIRED' });
  });

  it('credencial de outro usuário do laboratório não vale', async () => {
    const a = await assinante();
    const colega = await assinante(a.tenant);
    await f.credential(a.tenant, colega.userId);

    expect(recusada(await assinar(a))).toEqual({ status: 403, code: 'CREDENTIAL_REQUIRED' });
  });

  it('suspender a credencial vale na hora, sem esperar o token expirar', async () => {
    const a = await assinante();
    const credencial = await f.credential(a.tenant, a.userId);
    expect((await assinar(a)).status).toBe(200);

    await db.owner.query("UPDATE professional_credentials SET status = 'SUSPENSA' WHERE id = $1", [
      credencial,
    ]);

    expect(recusada(await assinar(a))).toEqual({ status: 403, code: 'CREDENTIAL_REQUIRED' });
  });
});
