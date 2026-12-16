import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
const totp = new Totp();

interface Usuario {
  readonly id: string;
  readonly email: string;
}

describe('fluxo de login (PLANEJAMENTO §6.1)', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;
  let hashDaSenha: string;

  const http = () => request(app.getHttpServer());

  async function usuario(over: Record<string, unknown> = {}): Promise<Usuario> {
    const email = `u${uuidv7()}@teste.local`;
    const id = await f.user({ email, password_hash: hashDaSenha, ...over });
    return { id, email };
  }

  /** Vínculo com perfil TENANT que tem `catalog.manage` (rota /fx/catalogo do fixture). */
  async function vincular(tenant: string, userId: string): Promise<string> {
    const membershipId = uuidv7();
    await db.owner.query(
      "INSERT INTO memberships (tenant_id, id, user_id, member_type) VALUES ($1, $2, $3, 'LAB')",
      [tenant, membershipId, userId],
    );
    const perfil = await f.accessProfile(tenant, 'LAB');
    await f.grantPermission(tenant, perfil, 'catalog.manage');
    await f.assignProfile(tenant, membershipId, perfil, { scope_type: 'TENANT' });
    return membershipId;
  }

  async function comMfa(u: Usuario): Promise<string> {
    const { secret } = totp.generate(u.email);
    const cifrado = new SecretCipher(TEST_MFA_ENCRYPTION_KEY).encrypt(
      Buffer.from(secret, 'utf8'),
      `user:${u.id}`,
    );
    await db.owner.query('UPDATE users SET mfa_enabled = true, mfa_secret_enc = $2 WHERE id = $1', [
      u.id,
      cifrado,
    ]);
    return secret;
  }

  const login = (email: string, password = SENHA) =>
    http().post('/auth/login').send({ email, password });

  const acessar = (token: string) =>
    http().get('/fx/catalogo').set('Authorization', `Bearer ${token}`);

  const cookieDeRefresh = (resposta: request.Response): string | undefined => {
    const cookies = resposta.headers['set-cookie'] as unknown as string[] | undefined;
    return cookies?.find((c) => c.startsWith('taxon_refresh='));
  };

  const valorDoCookie = (setCookie: string) => setCookie.split(';')[0] ?? '';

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

  describe('credenciais', () => {
    it('com um único vínculo ativo, emite o access token e o refresh em cookie seguro', async () => {
      const u = await usuario();
      const tenant = await f.tenant();
      await vincular(tenant, u.id);

      const resposta = await login(u.email);

      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ step: 'DONE', tenantId: tenant });
      expect((await acessar((resposta.body as { accessToken: string }).accessToken)).status).toBe(
        200,
      );
      expect(cookieDeRefresh(resposta)).toMatch(
        /^taxon_refresh=[\w-]{43}; Max-Age=43200; Path=\/auth; .*HttpOnly; Secure; SameSite=Strict$/,
      );
    });

    it('senha errada e e-mail inexistente dão a mesma resposta 401 INVALID_CREDENTIALS', async () => {
      const u = await usuario();
      await vincular(await f.tenant(), u.id);

      const errada = await login(u.email, 'outra-senha');
      const inexistente = await login('ninguem@teste.local');

      expect(errada.status).toBe(401);
      expect(errada.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
      expect(inexistente.body).toEqual(errada.body);
    });

    it.each([
      ['usuário inativo', { status: 'INATIVO' }],
      ['usuário sem senha definida (convite pendente)', { password_hash: null }],
    ])('%s recebe INVALID_CREDENTIALS', async (_caso, over) => {
      const u = await usuario(over);
      await vincular(await f.tenant(), u.id);

      const resposta = await login(u.email);

      expect(resposta.status).toBe(401);
      expect(resposta.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    });

    it('usuário sem nenhum vínculo ativo recebe 403 NO_ACTIVE_MEMBERSHIP', async () => {
      const u = await usuario();

      const resposta = await login(u.email);

      expect(resposta.status).toBe(403);
      expect(resposta.body).toMatchObject({ code: 'NO_ACTIVE_MEMBERSHIP' });
    });

    it('corpo inválido recebe 400', async () => {
      const resposta = await http().post('/auth/login').send({ email: 'x' });

      expect(resposta.status).toBe(400);
      expect(resposta.body).toMatchObject({ code: 'BAD_REQUEST' });
    });
  });

  describe('[RN-IDN-02] escolha e troca de tenant', () => {
    it('com dois vínculos, devolve a lista e um token de seleção, sem emitir sessão', async () => {
      const u = await usuario();
      const a = await f.tenant({ trade_name: 'Lab A' });
      const b = await f.tenant({ trade_name: 'Lab B' });
      await vincular(a, u.id);
      await vincular(b, u.id);

      const resposta = await login(u.email);

      expect(resposta.body).toMatchObject({
        step: 'SELECT_TENANT',
        tenants: [
          { tenantId: a, name: 'Lab A', memberType: 'LAB' },
          { tenantId: b, name: 'Lab B', memberType: 'LAB' },
        ],
      });
      expect(cookieDeRefresh(resposta)).toBeUndefined();
    });

    it('o token de seleção, trocado em switch-tenant, emite sessão no tenant escolhido', async () => {
      const u = await usuario();
      const a = await f.tenant();
      const b = await f.tenant();
      await vincular(a, u.id);
      await vincular(b, u.id);
      const { token } = (await login(u.email)).body as { token: string };

      const resposta = await http()
        .post('/auth/switch-tenant')
        .send({ tenantId: b, selectionToken: token });

      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ step: 'DONE', tenantId: b });
      expect(cookieDeRefresh(resposta)).toBeDefined();
      expect((await acessar((resposta.body as { accessToken: string }).accessToken)).status).toBe(
        200,
      );
    });

    /** Sessão em A (dois vínculos, A e B); devolve o cookie de refresh e o access token. */
    async function sessaoEmA(): Promise<{ a: string; b: string; cookie: string; access: string }> {
      const u = await usuario();
      const a = await f.tenant();
      const b = await f.tenant();
      await vincular(a, u.id);
      await vincular(b, u.id);
      const { token } = (await login(u.email)).body as { token: string };
      const emA = await http()
        .post('/auth/switch-tenant')
        .send({ tenantId: a, selectionToken: token });
      return {
        a,
        b,
        cookie: valorDoCookie(cookieDeRefresh(emA) ?? ''),
        access: (emA.body as { accessToken: string }).accessToken,
      };
    }

    const trocar = (tenantId: string, cookie: string) =>
      http().post('/auth/switch-tenant').set('Cookie', cookie).send({ tenantId });

    it('troca de tenant com a sessão atual emite token do novo tenant e encerra o refresh anterior', async () => {
      const { b, cookie } = await sessaoEmA();

      const resposta = await trocar(b, cookie);

      expect(resposta.body).toMatchObject({ step: 'DONE', tenantId: b });
      expect((await acessar((resposta.body as { accessToken: string }).accessToken)).status).toBe(
        200,
      );
      const anterior = await http().post('/auth/refresh').set('Cookie', cookie);
      expect(anterior.body).toMatchObject({ code: 'REFRESH_REUSED' });
    });

    it('o refresh emitido na troca renova a sessão no novo tenant', async () => {
      const { b, cookie } = await sessaoEmA();
      const novo = valorDoCookie(cookieDeRefresh(await trocar(b, cookie)) ?? '');

      const resposta = await http().post('/auth/refresh').set('Cookie', novo);

      expect(resposta.body).toMatchObject({ step: 'DONE', tenantId: b });
    });

    it('troca só com o access token, sem a sessão, recebe 401', async () => {
      const { b, access } = await sessaoEmA();

      const resposta = await http()
        .post('/auth/switch-tenant')
        .set('Authorization', `Bearer ${access}`)
        .send({ tenantId: b });

      expect(resposta.status).toBe(401);
    });

    it('troca com a sessão para tenant sem vínculo é recusada e a sessão continua valendo', async () => {
      const { a, cookie } = await sessaoEmA();

      const resposta = await trocar(await f.tenant(), cookie);
      const depois = await http().post('/auth/refresh').set('Cookie', cookie);

      expect(resposta.status).toBe(403);
      expect(resposta.body).toMatchObject({ code: 'MEMBERSHIP_UNAVAILABLE' });
      expect(depois.body).toMatchObject({ step: 'DONE', tenantId: a });
    });

    it('troca com refresh desconhecido recebe 401', async () => {
      const resposta = await trocar(uuidv7(), 'taxon_refresh=desconhecido');

      expect(resposta.status).toBe(401);
    });

    it('[RN-IDN-07] trocar de tenant mantém o prazo do login', async () => {
      const { a, b, cookie } = await sessaoEmA();
      await db.owner.query(
        "UPDATE user_sessions SET expires_at = now() + interval '10 minutes' WHERE tenant_id = $1",
        [a],
      );
      const { rows } = await db.owner.query<{ expires_at: Date }>(
        'SELECT expires_at FROM user_sessions WHERE tenant_id = $1',
        [a],
      );

      await trocar(b, cookie);

      const novo = await db.owner.query<{ expires_at: Date }>(
        'SELECT expires_at FROM user_sessions WHERE tenant_id = $1',
        [b],
      );
      expect(novo.rows.map((r) => r.expires_at.toISOString())).toEqual(
        rows.map((r) => r.expires_at.toISOString()),
      );
    });

    it('troca para tenant com vínculo inativo é recusada com MEMBERSHIP_UNAVAILABLE', async () => {
      const u = await usuario();
      const a = await f.tenant();
      const b = await f.tenant();
      await vincular(a, u.id);
      const vb = await vincular(b, u.id);
      const { token } = (await login(u.email)).body as { token: string };
      await db.owner.query("UPDATE memberships SET status = 'INATIVO' WHERE id = $1", [vb]);

      const resposta = await http()
        .post('/auth/switch-tenant')
        .send({ tenantId: b, selectionToken: token });

      expect(resposta.status).toBe(403);
      expect(resposta.body).toMatchObject({ code: 'MEMBERSHIP_UNAVAILABLE' });
    });

    it('troca para tenant sem vínculo nenhum também é recusada', async () => {
      const u = await usuario();
      await vincular(await f.tenant(), u.id);
      await vincular(await f.tenant(), u.id);
      const { token } = (await login(u.email)).body as { token: string };

      const resposta = await http()
        .post('/auth/switch-tenant')
        .send({ tenantId: await f.tenant(), selectionToken: token });

      expect(resposta.body).toMatchObject({ code: 'MEMBERSHIP_UNAVAILABLE' });
    });

    it('troca sem token de seleção nem access token recebe 401', async () => {
      const resposta = await http().post('/auth/switch-tenant').send({ tenantId: uuidv7() });

      expect(resposta.status).toBe(401);
    });

    it('o token de seleção não serve como access token', async () => {
      const u = await usuario();
      await vincular(await f.tenant(), u.id);
      await vincular(await f.tenant(), u.id);
      const { token } = (await login(u.email)).body as { token: string };

      expect((await acessar(token)).status).toBe(401);
    });
  });

  describe('MFA no login', () => {
    it('usuário com MFA passa pela etapa do código antes de receber a sessão', async () => {
      const u = await usuario();
      const tenant = await f.tenant();
      await vincular(tenant, u.id);
      const segredo = await comMfa(u);

      const etapa = await login(u.email);
      expect(etapa.body).toMatchObject({ step: 'MFA' });
      expect(cookieDeRefresh(etapa)).toBeUndefined();

      const resposta = await http()
        .post('/auth/mfa/verify')
        .send({
          token: (etapa.body as { token: string }).token,
          code: totp.codeAt(segredo, new Date()),
        });

      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ step: 'DONE', tenantId: tenant });
    });

    it('código errado recebe 401 INVALID_MFA_CODE', async () => {
      const u = await usuario();
      await vincular(await f.tenant(), u.id);
      const segredo = await comMfa(u);
      const { token } = (await login(u.email)).body as { token: string };
      const certo = totp.codeAt(segredo, new Date());
      const errado = certo === '000000' ? '111111' : '000000';

      const resposta = await http().post('/auth/mfa/verify').send({ token, code: errado });

      expect(resposta.status).toBe(401);
      expect(resposta.body).toMatchObject({ code: 'INVALID_MFA_CODE' });
    });

    it('token de etapa inválido recebe 401 INVALID_LOGIN_STEP', async () => {
      const resposta = await http()
        .post('/auth/mfa/verify')
        .send({ token: 'a.b.c', code: '123456' });

      expect(resposta.status).toBe(401);
      expect(resposta.body).toMatchObject({ code: 'INVALID_LOGIN_STEP' });
    });

    it('MFA desativado entre as etapas invalida o token da etapa', async () => {
      const u = await usuario();
      await vincular(await f.tenant(), u.id);
      const segredo = await comMfa(u);
      const { token } = (await login(u.email)).body as { token: string };
      await db.owner.query('UPDATE users SET mfa_enabled = false WHERE id = $1', [u.id]);

      const resposta = await http()
        .post('/auth/mfa/verify')
        .send({ token, code: totp.codeAt(segredo, new Date()) });

      expect(resposta.body).toMatchObject({ code: 'INVALID_LOGIN_STEP' });
    });

    it('o token da etapa MFA não serve para escolher tenant', async () => {
      const u = await usuario();
      const tenant = await f.tenant();
      await vincular(tenant, u.id);
      await comMfa(u);
      const { token } = (await login(u.email)).body as { token: string };

      const resposta = await http()
        .post('/auth/switch-tenant')
        .send({ tenantId: tenant, selectionToken: token });

      expect(resposta.status).toBe(401);
    });
  });

  describe('[RN-IDN-03] refresh rotativo', () => {
    async function sessao(): Promise<{ cookie: string; tenant: string }> {
      const u = await usuario();
      const tenant = await f.tenant();
      await vincular(tenant, u.id);
      const setCookie = cookieDeRefresh(await login(u.email)) ?? '';
      return { cookie: valorDoCookie(setCookie), tenant };
    }

    const refresh = (cookie: string) => http().post('/auth/refresh').set('Cookie', cookie);

    it('troca o refresh por um novo access token e um novo refresh', async () => {
      const { cookie, tenant } = await sessao();

      const resposta = await refresh(cookie);

      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ step: 'DONE', tenantId: tenant });
      const novo = cookieDeRefresh(resposta);
      expect(novo).toBeDefined();
      expect(valorDoCookie(novo ?? '')).not.toBe(cookie);
    });

    it('reusar um refresh já trocado revoga toda a família de sessões', async () => {
      const { cookie } = await sessao();
      const novo = valorDoCookie(cookieDeRefresh(await refresh(cookie)) ?? '');

      const reuso = await refresh(cookie);
      const depoisDoReuso = await refresh(novo);

      expect(reuso.status).toBe(401);
      expect(reuso.body).toMatchObject({ code: 'REFRESH_REUSED' });
      expect(depoisDoReuso.status).toBe(401);
    });

    it('refresh expirado recebe 401', async () => {
      const { cookie, tenant } = await sessao();
      await db.owner.query(
        "UPDATE user_sessions SET expires_at = now() - interval '1 second' WHERE tenant_id = $1",
        [tenant],
      );

      expect((await refresh(cookie)).status).toBe(401);
    });

    describe('[RN-IDN-07] sessão dura no máximo 12 h desde o login', () => {
      const prazos = async (tenant: string) =>
        (
          await db.owner.query<{ expires_at: Date }>(
            'SELECT expires_at FROM user_sessions WHERE tenant_id = $1 ORDER BY created_at',
            [tenant],
          )
        ).rows.map((r) => r.expires_at.toISOString());

      it('renovar o refresh mantém o prazo do login, sem estender', async () => {
        const { cookie, tenant } = await sessao();
        await db.owner.query(
          "UPDATE user_sessions SET expires_at = now() + interval '10 minutes' WHERE tenant_id = $1",
          [tenant],
        );
        const [doLogin] = await prazos(tenant);

        const resposta = await refresh(cookie);

        expect(resposta.status).toBe(200);
        expect(await prazos(tenant)).toEqual([doLogin, doLogin]);
      });
    });

    it('refresh sem cookie ou com valor desconhecido recebe 401', async () => {
      expect((await http().post('/auth/refresh')).status).toBe(401);
      expect((await refresh('taxon_refresh=desconhecido')).status).toBe(401);
    });

    it('refresh de vínculo que ficou inativo recebe 401', async () => {
      const { cookie, tenant } = await sessao();
      await db.owner.query("UPDATE memberships SET status = 'INATIVO' WHERE tenant_id = $1", [
        tenant,
      ]);

      expect((await refresh(cookie)).status).toBe(401);
    });

    it('refresh de usuário desativado recebe 401 e encerra a família', async () => {
      const { cookie, tenant } = await sessao();
      await db.owner.query(
        'UPDATE users SET status = $2 WHERE id = (SELECT user_id FROM memberships WHERE tenant_id = $1)',
        [tenant, 'INATIVO'],
      );

      const resposta = await refresh(cookie);

      expect(resposta.status).toBe(401);
      const { rows } = await db.owner.query<{ abertas: number }>(
        'SELECT count(*)::int AS abertas FROM user_sessions WHERE tenant_id = $1 AND revoked_at IS NULL',
        [tenant],
      );
      expect(rows[0]?.abertas).toBe(0);
    });

    it('logout sem cookie responde 204', async () => {
      expect((await http().post('/auth/logout')).status).toBe(204);
    });

    it('logout revoga a sessão e apaga o cookie', async () => {
      const { cookie } = await sessao();

      const saida = await http().post('/auth/logout').set('Cookie', cookie);

      expect(saida.status).toBe(204);
      expect(cookieDeRefresh(saida)).toMatch(/^taxon_refresh=; Max-Age=0; Path=\/auth/);
      expect((await refresh(cookie)).status).toBe(401);
    });
  });
});
