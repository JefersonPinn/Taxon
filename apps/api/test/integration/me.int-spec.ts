import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  SUPPORT_PERMISSIONS,
  can,
  type LabUnitId,
  type PermissionCode,
  type ProfileGrant,
} from '@taxon/shared';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { AuthModule } from '../../src/core/auth/auth.module.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { CoreModule } from '../../src/core/core.module.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { IdentityModule } from '../../src/modules/identity/identity.module.js';
import { testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

interface Me {
  readonly user: { id: string; name: string; email: string; mfaEnabled: boolean };
  readonly tenantId: string;
  readonly membershipId: string | null;
  readonly supportGrantId?: string;
  readonly memberships: readonly { tenantId: string; membershipId: string; tenantName: string }[];
  readonly grants: readonly ProfileGrant[];
}

describe('GET /me — usuário, vínculos e permissões efetivas com escopos', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;
  let tokens: AccessTokenService;

  const me = (token?: string) => {
    const req = request(app.getHttpServer()).get('/me');
    return token === undefined ? req : req.set('Authorization', `Bearer ${token}`);
  };

  async function vinculo(tenant: string, userId: string): Promise<string> {
    const id = uuidv7();
    await db.owner.query(
      "INSERT INTO memberships (tenant_id, id, user_id, member_type) VALUES ($1, $2, $3, 'LAB')",
      [tenant, id, userId],
    );
    return id;
  }

  async function perfil(
    tenant: string,
    membershipId: string,
    permissoes: readonly PermissionCode[],
    escopo: Record<string, unknown>,
  ): Promise<{ id: string; name: string }> {
    const id = await f.accessProfile(tenant, 'LAB');
    for (const code of permissoes) {
      await f.grantPermission(tenant, id, code);
    }
    await f.assignProfile(tenant, membershipId, id, escopo);
    const { rows } = await db.owner.query<{ name: string }>(
      'SELECT name FROM access_profiles WHERE id = $1',
      [id],
    );
    return { id, name: rows[0]?.name ?? '' };
  }

  const tradeName = async (tenant: string) =>
    (
      await db.owner.query<{ trade_name: string }>('SELECT trade_name FROM tenants WHERE id = $1', [
        tenant,
      ])
    ).rows[0]?.trade_name;

  beforeAll(async () => {
    db = await createTestDatabase();
    await syncPermissions(db.owner);
    f = new DbFixtures(db.owner);
    const ref = await Test.createTestingModule({
      imports: [CoreModule, AuthModule, IdentityModule],
    })
      .overrideProvider(APP_CONFIG)
      .useValue(testAppConfig(db.name))
      .compile();
    app = ref.createNestApplication<INestApplication<Server>>();
    await app.init();
    tokens = app.get(AccessTokenService);
  });

  afterAll(async () => {
    await app.close();
    await db.drop();
  });

  it('devolve o usuário, o tenant da sessão, os vínculos e os perfis com escopo', async () => {
    const tenantA = await f.tenant();
    const tenantB = await f.tenant();
    const unidade = await f.labUnit(tenantA);
    const email = `me${uuidv7()}@teste.local`;
    const userId = await f.user({ email, name: 'Ana Souza' });
    const vinculoA = await vinculo(tenantA, userId);
    const vinculoB = await vinculo(tenantB, userId);
    const geral = await perfil(tenantA, vinculoA, ['order.read'], { scope_type: 'TENANT' });
    const daUnidade = await perfil(tenantA, vinculoA, ['result.enter'], {
      scope_type: 'LAB_UNIT',
      lab_unit_id: unidade,
    });

    const resposta = await me(
      await tokens.issue({ userId, tenantId: tenantA, membershipId: vinculoA }),
    );

    expect(resposta.status).toBe(200);
    const body = resposta.body as Me;
    expect(body.user).toEqual({ id: userId, name: 'Ana Souza', email, mfaEnabled: false });
    expect(body.tenantId).toBe(tenantA);
    expect(body.membershipId).toBe(vinculoA);
    expect(body.supportGrantId).toBeUndefined();
    expect([...body.memberships].sort((a, b) => a.tenantId.localeCompare(b.tenantId))).toEqual(
      [
        { tenantId: tenantA, membershipId: vinculoA, tenantName: await tradeName(tenantA) },
        { tenantId: tenantB, membershipId: vinculoB, tenantName: await tradeName(tenantB) },
      ].sort((a, b) => a.tenantId.localeCompare(b.tenantId)),
    );
    expect([...body.grants].sort((a, b) => a.profileId.localeCompare(b.profileId))).toEqual(
      [
        {
          profileId: geral.id,
          profileName: geral.name,
          permissions: ['order.read'],
          scope: { type: 'TENANT' },
        },
        {
          profileId: daUnidade.id,
          profileName: daUnidade.name,
          permissions: ['result.enter'],
          scope: { type: 'LAB_UNIT', labUnitId: unidade },
        },
      ].sort((a, b) => a.profileId.localeCompare(b.profileId)),
    );
  });

  it('[RN-PRM-08] os perfis devolvidos alimentam o can() do front com o mesmo resultado do backend', async () => {
    const tenant = await f.tenant();
    const unidade = (await f.labUnit(tenant)) as LabUnitId;
    const outra = (await f.labUnit(tenant)) as LabUnitId;
    const userId = await f.user();
    const membershipId = await vinculo(tenant, userId);
    await perfil(tenant, membershipId, ['result.enter'], {
      scope_type: 'LAB_UNIT',
      lab_unit_id: unidade,
    });

    const { grants } = (await me(await tokens.issue({ userId, tenantId: tenant, membershipId })))
      .body as Me;

    expect(can(grants, 'result.enter', { labUnitIds: [unidade] })).toBe(true);
    expect(can(grants, 'result.enter', { labUnitIds: [outra] })).toBe(false);
    expect(can(grants, 'order.read', {})).toBe(false);
  });

  it('quem não tem perfil recebe a lista de perfis vazia', async () => {
    const tenant = await f.tenant();
    const userId = await f.user();
    const membershipId = await vinculo(tenant, userId);

    const resposta = await me(await tokens.issue({ userId, tenantId: tenant, membershipId }));

    expect(resposta.status).toBe(200);
    expect((resposta.body as Me).grants).toEqual([]);
  });

  it('sem token, ou com token inválido, responde 401', async () => {
    expect((await me()).status).toBe(401);
    expect((await me('a.b.c')).status).toBe(401);
  });

  it('[RN-IDN-06] no acesso de suporte, mostra a concessão no lugar do vínculo e só as leituras', async () => {
    const tenant = await f.tenant();
    const adminId = await f.user();
    await db.owner.query("INSERT INTO platform_admins (user_id, level) VALUES ($1, 'SUPPORT')", [
      adminId,
    ]);
    const supportGrantId = uuidv7();
    await db.owner.query(
      `INSERT INTO support_access_grants
         (tenant_id, id, granted_by, platform_admin_user_id, reason, expires_at)
       VALUES ($1, $2, $3, $4, 'Investigar divergência no faturamento', now() + interval '1 hour')`,
      [tenant, supportGrantId, await f.user(), adminId],
    );

    const resposta = await me(
      await tokens.issue({ userId: adminId, tenantId: tenant, supportGrantId }),
    );

    expect(resposta.status).toBe(200);
    const body = resposta.body as Me;
    expect(body.membershipId).toBeNull();
    expect(body.supportGrantId).toBe(supportGrantId);
    expect(body.grants.flatMap((g) => g.permissions)).toEqual(SUPPORT_PERMISSIONS);
    const { rows } = await db.owner.query<{ action: string; permission_used: string | null }>(
      'SELECT action, permission_used FROM audit_logs WHERE entity_id = $1',
      [supportGrantId],
    );
    expect(rows).toEqual([{ action: 'SUPPORT_REQUEST', permission_used: null }]);
  });
});
