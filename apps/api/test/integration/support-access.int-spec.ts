import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { AuthModule } from '../../src/core/auth/auth.module.js';
import { PasswordHasher } from '../../src/core/auth/password-hasher.js';
import { Totp } from '../../src/core/auth/totp.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { CoreModule } from '../../src/core/core.module.js';
import { SecretCipher } from '../../src/core/crypto/secret-cipher.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { IdentityModule } from '../../src/modules/identity/identity.module.js';
import { AuthFixtureModule } from '../fixtures/routes/auth-fixture.module.js';
import { TEST_MFA_ENCRYPTION_KEY, testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

const SENHA = 'senha-de-teste-123';
const RAPIDO = { memoryKiB: 64, passes: 1, parallelism: 1 };
const MOTIVO = 'Investigar divergência no faturamento';
const totp = new Totp();

interface Admin {
  readonly id: string;
  readonly email: string;
  readonly secret: string;
}

describe('[RN-IDN-06] suporte da plataforma só entra com concessão', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;
  let hashDaSenha: string;

  const http = () => request(app.getHttpServer());

  /** Usuário com senha e MFA; em `platform_admins` por padrão. */
  async function admin({ plataforma = true, mfa = true } = {}): Promise<Admin> {
    const email = `admin${uuidv7()}@teste.local`;
    const id = await f.user({ email, password_hash: hashDaSenha });
    const { secret } = totp.generate(email);
    if (mfa) {
      const cifrado = new SecretCipher(TEST_MFA_ENCRYPTION_KEY).encrypt(
        Buffer.from(secret, 'utf8'),
        `user:${id}`,
      );
      await db.owner.query(
        'UPDATE users SET mfa_enabled = true, mfa_secret_enc = $2 WHERE id = $1',
        [id, cifrado],
      );
    }
    if (plataforma) {
      await db.owner.query("INSERT INTO platform_admins (user_id, level) VALUES ($1, 'SUPPORT')", [
        id,
      ]);
    }
    return { id, email, secret };
  }

  /** Token de quem administra o laboratório, com as permissões dadas em escopo TENANT. */
  async function gerente(tenant: string, permissoes: readonly string[] = ['support.grant']) {
    const membershipId = await f.membership(tenant);
    const { rows } = await db.owner.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [membershipId],
    );
    const perfil = await f.accessProfile(tenant, 'LAB');
    for (const code of permissoes) {
      await f.grantPermission(tenant, perfil, code);
    }
    await f.assignProfile(tenant, membershipId, perfil, { scope_type: 'TENANT' });
    return await app
      .get(AccessTokenService)
      .issue({ userId: rows[0]?.user_id ?? '', tenantId: tenant, membershipId });
  }

  const conceder = async (
    tenant: string,
    corpo: Record<string, unknown>,
    token?: string,
  ): Promise<request.Response> =>
    http()
      .post('/support-grants')
      .set('Authorization', `Bearer ${token ?? (await gerente(tenant))}`)
      .send(corpo);

  /** Concessão gravada direto no banco, com período relativo ao relógio do banco. */
  async function concessaoNoBanco(tenant: string, adminId: string, inicio: string, fim: string) {
    const id = uuidv7();
    const autor = await f.user();
    await db.owner.query(
      `INSERT INTO support_access_grants
         (tenant_id, id, granted_by, platform_admin_user_id, reason, starts_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, now() + $6::interval, now() + $7::interval)`,
      [tenant, id, autor, adminId, MOTIVO, inicio, fim],
    );
    return id;
  }

  const entrar = (a: Admin, tenant: string, over: Record<string, unknown> = {}) =>
    http()
      .post('/auth/support/enter')
      .send({
        email: a.email,
        password: SENHA,
        code: totp.codeAt(a.secret, new Date()),
        tenantId: tenant,
        ...over,
      });

  const lerUnidade = (token: string, unidade: string) =>
    http().get(`/fx/unidades/${unidade}`).set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    db = await createTestDatabase();
    await syncPermissions(db.owner);
    f = new DbFixtures(db.owner);
    hashDaSenha = await new PasswordHasher(RAPIDO).hash(SENHA);
    const ref = await Test.createTestingModule({
      imports: [CoreModule, AuthModule, IdentityModule, AuthFixtureModule],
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

  describe('entrada no laboratório', () => {
    it('admin da plataforma sem concessão recebe 403 SUPPORT_GRANT_REQUIRED', async () => {
      const a = await admin();

      const resposta = await entrar(a, await f.tenant());

      expect(resposta.status).toBe(403);
      expect(resposta.body).toMatchObject({ code: 'SUPPORT_GRANT_REQUIRED' });
    });

    it('com concessão do gerente, entra com senha e código e lê dados do laboratório', async () => {
      const tenant = await f.tenant();
      const unidade = await f.labUnit(tenant);
      const a = await admin();
      const concessao = await conceder(tenant, {
        platformAdminUserId: a.id,
        reason: MOTIVO,
        hours: 4,
      });
      expect(concessao.status).toBe(201);

      const resposta = await entrar(a, tenant);

      expect(resposta.status).toBe(200);
      const { accessToken } = resposta.body as { accessToken: string };
      expect((await lerUnidade(accessToken, unidade)).status).toBe(200);
    });

    it('com concessão, o suporte só lê: ação que não é leitura recebe 403', async () => {
      const tenant = await f.tenant();
      const a = await admin();
      await concessaoNoBanco(tenant, a.id, '-1 minute', '1 hour');
      const { accessToken } = (await entrar(a, tenant)).body as { accessToken: string };

      const resposta = await http()
        .get('/fx/catalogo')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(resposta.status).toBe(403);
    });

    it('concessão expirada recebe 403', async () => {
      const tenant = await f.tenant();
      const a = await admin();
      await concessaoNoBanco(tenant, a.id, '-2 hours', '-1 hour');

      expect((await entrar(a, tenant)).body).toMatchObject({ code: 'SUPPORT_GRANT_REQUIRED' });
    });

    it('concessão que ainda não começou recebe 403', async () => {
      const tenant = await f.tenant();
      const a = await admin();
      await concessaoNoBanco(tenant, a.id, '1 hour', '2 hours');

      expect((await entrar(a, tenant)).body).toMatchObject({ code: 'SUPPORT_GRANT_REQUIRED' });
    });

    it('concessão em outro laboratório não vale', async () => {
      const a = await admin();
      await concessaoNoBanco(await f.tenant(), a.id, '-1 minute', '1 hour');

      expect((await entrar(a, await f.tenant())).body).toMatchObject({
        code: 'SUPPORT_GRANT_REQUIRED',
      });
    });

    it('usuário que não é admin da plataforma recebe a mesma resposta', async () => {
      const tenant = await f.tenant();
      const comum = await admin({ plataforma: false });
      await concessaoNoBanco(tenant, comum.id, '-1 minute', '1 hour');

      expect((await entrar(comum, tenant)).body).toMatchObject({
        code: 'SUPPORT_GRANT_REQUIRED',
      });
    });

    it('senha errada recebe 401 INVALID_CREDENTIALS', async () => {
      const a = await admin();

      const resposta = await entrar(a, await f.tenant(), { password: 'outra-senha' });

      expect(resposta.status).toBe(401);
      expect(resposta.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    });

    it('código errado recebe 401 INVALID_MFA_CODE', async () => {
      const tenant = await f.tenant();
      const a = await admin();
      await concessaoNoBanco(tenant, a.id, '-1 minute', '1 hour');
      const certo = totp.codeAt(a.secret, new Date());

      const resposta = await entrar(a, tenant, { code: certo === '000000' ? '111111' : '000000' });

      expect(resposta.status).toBe(401);
      expect(resposta.body).toMatchObject({ code: 'INVALID_MFA_CODE' });
    });

    it('admin sem MFA configurado recebe 403 MFA_REQUIRED', async () => {
      const tenant = await f.tenant();
      const a = await admin({ mfa: false });
      await concessaoNoBanco(tenant, a.id, '-1 minute', '1 hour');

      expect((await entrar(a, tenant)).body).toMatchObject({ code: 'MFA_REQUIRED' });
    });

    it('token de suporte de concessão vencida deixa de valer, mesmo dentro dos 15 min', async () => {
      const tenant = await f.tenant();
      const unidade = await f.labUnit(tenant);
      const a = await admin();
      const vencida = await concessaoNoBanco(tenant, a.id, '-2 hours', '-1 second');
      const token = await app
        .get(AccessTokenService)
        .issue({ userId: a.id, tenantId: tenant, supportGrantId: vencida });

      expect((await lerUnidade(token, unidade)).status).toBe(401);
    });
  });

  describe('concessão pelo gerente', () => {
    it.each([
      ['validade acima de 24 h', { hours: 25 }],
      ['validade zero', { hours: 0 }],
      ['motivo curto', { reason: 'curto' }],
    ])('%s recebe 400', async (_caso, over) => {
      const tenant = await f.tenant();
      const a = await admin();

      const resposta = await conceder(tenant, {
        platformAdminUserId: a.id,
        reason: MOTIVO,
        hours: 4,
        ...over,
      });

      expect(resposta.status).toBe(400);
    });

    it('conceder a quem não é admin da plataforma recebe 422 NOT_A_PLATFORM_ADMIN', async () => {
      const tenant = await f.tenant();
      const comum = await admin({ plataforma: false });

      const resposta = await conceder(tenant, {
        platformAdminUserId: comum.id,
        reason: MOTIVO,
        hours: 4,
      });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'NOT_A_PLATFORM_ADMIN' });
    });

    it('sem support.grant recebe 403', async () => {
      const tenant = await f.tenant();
      const a = await admin();

      const resposta = await conceder(
        tenant,
        { platformAdminUserId: a.id, reason: MOTIVO, hours: 4 },
        await gerente(tenant, ['order.read']),
      );

      expect(resposta.status).toBe(403);
    });
  });

  describe('auditoria do acesso de suporte', () => {
    it('registra a concessão, a entrada e cada requisição do suporte', async () => {
      const tenant = await f.tenant();
      const unidade = await f.labUnit(tenant);
      const a = await admin();
      await conceder(tenant, { platformAdminUserId: a.id, reason: MOTIVO, hours: 4 });
      const { accessToken } = (await entrar(a, tenant)).body as { accessToken: string };
      const leitura = await lerUnidade(accessToken, unidade);

      const { rows } = await db.owner.query<{
        entity_name: string;
        entity_id: string;
        action: string;
        actor_user_id: string;
        actor_membership_id: string | null;
        permission_used: string | null;
        scope_used: unknown;
        request_id: string;
      }>(
        `SELECT entity_name, entity_id, action, actor_user_id, actor_membership_id,
                permission_used, scope_used, request_id
           FROM audit_logs WHERE tenant_id = $1 ORDER BY seq`,
        [tenant],
      );
      const [criacao, entrada, requisicao, ...resto] = rows;
      const concessao = criacao?.entity_id ?? '';

      expect(resto).toEqual([]);
      expect(criacao).toMatchObject({
        entity_name: 'support_access_grant',
        action: 'CREATE',
        permission_used: 'support.grant',
      });
      const doSuporte = {
        entity_name: 'support_access_grant',
        entity_id: concessao,
        actor_user_id: a.id,
        actor_membership_id: null,
        scope_used: [{ type: 'SUPPORT_GRANT', supportGrantId: concessao }],
      };
      expect(entrada).toMatchObject({ ...doSuporte, action: 'SUPPORT_ENTER' });
      expect(requisicao).toMatchObject({
        ...doSuporte,
        action: 'SUPPORT_REQUEST',
        permission_used: 'order.read',
        request_id: leitura.headers['x-request-id'],
      });
    });
  });
});
