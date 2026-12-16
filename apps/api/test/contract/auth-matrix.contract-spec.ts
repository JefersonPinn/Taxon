import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PERMISSIONS, findPermission, type PermissionCode } from '@taxon/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { AuthModule } from '../../src/core/auth/auth.module.js';
import { StepUpTokenService } from '../../src/core/auth/step-up-token.service.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { CoreModule } from '../../src/core/core.module.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { SystemClock } from '../../src/core/time/clock.js';
import { AuthFixtureModule } from '../fixtures/routes/auth-fixture.module.js';
import { listRoutes, type RouteInfo } from '../support/contract/route-guardian.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';
import { TEST_JWT_PRIVATE_KEY, testAppConfig } from '../support/app/test-config.js';

interface Usuario {
  readonly token: string;
  readonly userId: string;
  readonly membershipId: string;
}

describe('matriz de autenticação e autorização por rota', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;
  let tokens: AccessTokenService;
  let stepUps: StepUpTokenService;
  let tenantA: string;
  let tenantB: string;
  let unidadeA: string;
  let unidadeB: string;
  let rotasProtegidas: RouteInfo[];
  let rotasComPermissao: (RouteInfo & { permission: NonNullable<RouteInfo['permission']> })[];

  const exigeMfa = (codes: readonly PermissionCode[]) =>
    codes.some((c) => findPermission(c).requiresMfa);

  const exigeCredencial = (codes: readonly PermissionCode[]) =>
    codes.some((c) => findPermission(c).requiresCredential);

  /**
   * Cria usuário com vínculo no tenant e um perfil de escopo TENANT com as permissões dadas.
   * Por padrão, configura MFA (RN-IDN-04) e credencial verificada (RN-PRM-07) quando alguma
   * permissão os exige.
   */
  async function usuario(
    tenant: string,
    permissoes: readonly PermissionCode[],
    {
      mfa = exigeMfa(permissoes),
      credencial = exigeCredencial(permissoes),
    }: { mfa?: boolean; credencial?: boolean } = {},
  ): Promise<Usuario> {
    const membershipId = await f.membership(tenant);
    const { rows } = await db.owner.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [membershipId],
    );
    const userId = rows[0]?.user_id ?? '';
    await db.owner.query('UPDATE users SET mfa_enabled = $2 WHERE id = $1', [userId, mfa]);
    if (credencial) {
      await f.credential(tenant, userId);
    }
    const perfil = await f.accessProfile(tenant, 'LAB');
    for (const code of permissoes) {
      await f.grantPermission(tenant, perfil, code);
    }
    await f.assignProfile(tenant, membershipId, perfil, { scope_type: 'TENANT' });
    const token = await tokens.issue({ userId, tenantId: tenant, membershipId });
    return { token, userId, membershipId };
  }

  const todasDaAudiencia = (code: PermissionCode) => {
    const audiencia = findPermission(code).audience;
    return PERMISSIONS.filter((p) => p.audience === audiencia).map((p) => p.code);
  };

  /** Parâmetros de path apontam para um recurso do próprio tenant A. */
  const preencher = (path: string) => path.replaceAll(/:\w+/g, unidadeA);

  const chamar = (rota: Pick<RouteInfo, 'method' | 'path'>, token?: string, stepUp?: string) => {
    const req = request(app.getHttpServer())[
      rota.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete'
    ](preencher(rota.path));
    if (stepUp !== undefined) {
      req.set('X-Step-Up-Token', stepUp);
    }
    return token === undefined ? req : req.set('Authorization', `Bearer ${token}`);
  };

  /** Reautenticação recente, para as permissões que exigem step-up (RN-IDN-05). */
  const stepUpSeExigido = async (code: PermissionCode, u: Usuario) =>
    findPermission(code).requiresStepUp ? await stepUps.issue(u) : undefined;

  beforeAll(async () => {
    db = await createTestDatabase();
    await syncPermissions(db.owner);
    f = new DbFixtures(db.owner);
    tenantA = await f.tenant();
    tenantB = await f.tenant();
    unidadeA = await f.labUnit(tenantA);
    unidadeB = await f.labUnit(tenantB);
    tokens = new AccessTokenService(TEST_JWT_PRIVATE_KEY, new SystemClock());
    stepUps = new StepUpTokenService(TEST_JWT_PRIVATE_KEY, new SystemClock());

    const ref = await Test.createTestingModule({
      imports: [CoreModule, AuthModule, AuthFixtureModule],
    })
      .overrideProvider(APP_CONFIG)
      .useValue(testAppConfig(db.name))
      .compile();
    app = ref.createNestApplication<INestApplication<Server>>();
    await app.init();

    const rotas = listRoutes(app);
    rotasProtegidas = rotas.filter((r) => !r.isPublic);
    rotasComPermissao = rotas.flatMap((r) =>
      r.permission === undefined ? [] : [{ ...r, permission: r.permission }],
    );
  });

  afterAll(async () => {
    await app.close();
    await db.drop();
  });

  describe('[RN-PRM-02] 401 sem autenticação e 403 sem a permissão exigida', () => {
    it('rota pública responde sem token', async () => {
      const resposta = await chamar({ method: 'GET', path: '/fx/publica' });

      expect(resposta.status).toBe(200);
    });

    it('toda rota protegida responde 401 sem token', async () => {
      const status = await Promise.all(rotasProtegidas.map(async (r) => (await chamar(r)).status));

      expect(rotasProtegidas.length).toBeGreaterThan(0);
      expect(status.every((s) => s === 401)).toBe(true);
    });

    it('toda rota protegida responde 401 com token inválido', async () => {
      const status = await Promise.all(
        rotasProtegidas.map(async (r) => (await chamar(r, 'nao-e-um-jwt')).status),
      );

      expect(status.every((s) => s === 401)).toBe(true);
    });

    it('toda rota responde 403 a quem tem todas as permissões da audiência menos a exigida', async () => {
      const resultados = await Promise.all(
        rotasComPermissao.map(async (r) => {
          const quase = todasDaAudiencia(r.permission.code).filter((c) => c !== r.permission.code);
          const { token } = await usuario(tenantA, quase);
          return { rota: `${r.method} ${r.path}`, status: (await chamar(r, token)).status };
        }),
      );

      expect(resultados.filter((r) => r.status !== 403)).toEqual([]);
    });

    it('toda rota responde 200 a quem tem a permissão exigida', async () => {
      const resultados = await Promise.all(
        rotasComPermissao.map(async (r) => {
          const u = await usuario(tenantA, [r.permission.code]);
          const stepUp = await stepUpSeExigido(r.permission.code, u);
          return {
            rota: `${r.method} ${r.path}`,
            status: (await chamar(r, u.token, stepUp)).status,
          };
        }),
      );

      expect(resultados.filter((r) => r.status !== 200)).toEqual([]);
    });

    it('rota @Authenticated atende quem tem sessão válida, mesmo sem nenhuma permissão', async () => {
      const { token } = await usuario(tenantA, []);

      const resposta = await chamar({ method: 'GET', path: '/fx/autenticada' }, token);

      expect(resposta.status).toBe(200);
    });

    it('rota @Authenticated entra na verificação de 401 das rotas protegidas', () => {
      expect(rotasProtegidas.map((r) => r.path)).toContain('/fx/autenticada');
    });

    it('rota sem declaração é negada mesmo a quem tem todas as permissões (fail-closed)', async () => {
      const { token } = await usuario(tenantA, todasDaAudiencia('order.read'));

      const resposta = await chamar({ method: 'GET', path: '/fx/sem-declaracao' }, token);

      expect(resposta.status).toBe(403);
    });
  });

  describe('[RN-IDN-04] MFA obrigatório por permissão', () => {
    const rotasQueExigemMfa = () =>
      rotasComPermissao.filter((r) => findPermission(r.permission.code).requiresMfa);

    it('toda rota cuja permissão exige MFA responde 403 MFA_REQUIRED a quem não configurou MFA', async () => {
      const resultados = await Promise.all(
        rotasQueExigemMfa().map(async (r) => {
          const { token } = await usuario(tenantA, [r.permission.code], { mfa: false });
          const resposta = await chamar(r, token);
          return {
            rota: `${r.method} ${r.path}`,
            status: resposta.status,
            code: (resposta.body as { code?: string }).code,
          };
        }),
      );

      expect(rotasQueExigemMfa().length).toBeGreaterThan(0);
      expect(resultados.filter((r) => r.status !== 403 || r.code !== 'MFA_REQUIRED')).toEqual([]);
    });

    it('rota cuja permissão não exige MFA atende quem não configurou MFA', async () => {
      const { token } = await usuario(tenantA, ['catalog.manage'], { mfa: false });

      expect((await chamar({ method: 'GET', path: '/fx/catalogo' }, token)).status).toBe(200);
    });

    it('sem a permissão, a resposta é 403 comum mesmo sem MFA (não revela o requisito)', async () => {
      const { token } = await usuario(tenantA, ['catalog.manage'], { mfa: false });

      const resposta = await chamar({ method: 'GET', path: '/fx/faturamento' }, token);

      expect(resposta.status).toBe(403);
      expect(resposta.body).toMatchObject({ code: 'FORBIDDEN' });
    });

    it('desativar o MFA vale na hora, sem esperar o token expirar', async () => {
      const u = await usuario(tenantA, ['billing.manage']);
      expect((await chamar({ method: 'GET', path: '/fx/faturamento' }, u.token)).status).toBe(200);

      await db.owner.query('UPDATE users SET mfa_enabled = false WHERE id = $1', [u.userId]);

      const resposta = await chamar({ method: 'GET', path: '/fx/faturamento' }, u.token);
      expect(resposta.body).toMatchObject({ code: 'MFA_REQUIRED' });
    });
  });

  describe('[RN-PRM-07] credencial profissional exigida por permissão', () => {
    it('toda rota cuja permissão exige credencial responde 403 CREDENTIAL_REQUIRED a quem não tem', async () => {
      const comCredencial = rotasComPermissao.filter(
        (r) => findPermission(r.permission.code).requiresCredential,
      );
      const resultados = await Promise.all(
        comCredencial.map(async (r) => {
          const u = await usuario(tenantA, [r.permission.code], { credencial: false });
          const resposta = await chamar(r, u.token, await stepUpSeExigido(r.permission.code, u));
          return {
            rota: `${r.method} ${r.path}`,
            status: resposta.status,
            code: (resposta.body as { code?: string }).code,
          };
        }),
      );

      expect(comCredencial.length).toBeGreaterThan(0);
      expect(
        resultados.filter((r) => r.status !== 403 || r.code !== 'CREDENTIAL_REQUIRED'),
      ).toEqual([]);
    });
  });

  describe('[RN-IDN-05] step-up exigido por permissão', () => {
    it('toda rota cuja permissão exige step-up responde 403 STEP_UP_REQUIRED sem ele', async () => {
      const comStepUp = rotasComPermissao.filter(
        (r) => findPermission(r.permission.code).requiresStepUp,
      );
      const resultados = await Promise.all(
        comStepUp.map(async (r) => {
          const { token } = await usuario(tenantA, [r.permission.code]);
          const resposta = await chamar(r, token);
          return {
            rota: `${r.method} ${r.path}`,
            status: resposta.status,
            code: (resposta.body as { code?: string }).code,
          };
        }),
      );

      expect(comStepUp.length).toBeGreaterThan(0);
      expect(resultados.filter((r) => r.status !== 403 || r.code !== 'STEP_UP_REQUIRED')).toEqual(
        [],
      );
    });
  });

  describe('[RN-TEN-04] recurso de outro tenant responde 404', () => {
    /**
     * Para cada rota com resolver: cria o recurso no tenant dado e devolve o path concreto.
     * Rota nova com resolver sem fábrica aqui reprova o teste abaixo.
     */
    const FABRICAS: Record<string, (tenant: string) => Promise<string>> = {
      'GET /fx/unidades/:id': async (tenant) => `/fx/unidades/${await f.labUnit(tenant)}`,
    };

    const rotasComResolver = () =>
      rotasComPermissao.filter((r) => r.permission.resolver !== undefined);

    it('toda rota com resolver tem fábrica de recurso para o teste entre tenants', () => {
      const semFabrica = rotasComResolver()
        .map((r) => `${r.method} ${r.path}`)
        .filter((chave) => !(chave in FABRICAS));

      expect(semFabrica).toEqual([]);
    });

    it('toda rota com resolver dá 404 para recurso do tenant B acessado com token do tenant A', async () => {
      const resultados = await Promise.all(
        rotasComResolver().map(async (r) => {
          const chave = `${r.method} ${r.path}`;
          const fabrica = FABRICAS[chave];
          if (fabrica === undefined) {
            return { rota: chave, status: 'sem fábrica' };
          }
          const { token } = await usuario(tenantA, [r.permission.code]);
          const path = await fabrica(tenantB);
          return { rota: chave, status: (await chamar({ method: r.method, path }, token)).status };
        }),
      );

      expect(rotasComResolver().length).toBeGreaterThan(0);
      expect(resultados.filter((r) => r.status !== 404)).toEqual([]);
    });

    it('a resposta é igual à de um recurso inexistente (não vaza existência)', async () => {
      const { token } = await usuario(tenantA, ['order.read']);

      const deOutro = await chamar({ method: 'GET', path: `/fx/unidades/${unidadeB}` }, token);
      const inexistente = await chamar(
        { method: 'GET', path: '/fx/unidades/0190a000-0000-7000-8000-00000000dead' },
        token,
      );

      expect({ status: deOutro.status, body: deOutro.body as unknown }).toEqual({
        status: inexistente.status,
        body: inexistente.body as unknown,
      });
    });
  });

  describe('sessão representada pelo token', () => {
    const rota = { method: 'GET', path: '/fx/catalogo' } as const;

    it('vínculo inativo responde 401', async () => {
      const u = await usuario(tenantA, ['catalog.manage']);
      await db.owner.query("UPDATE memberships SET status = 'INATIVO' WHERE id = $1", [
        u.membershipId,
      ]);

      expect((await chamar(rota, u.token)).status).toBe(401);
    });

    it('usuário inativo responde 401', async () => {
      const u = await usuario(tenantA, ['catalog.manage']);
      await db.owner.query("UPDATE users SET status = 'INATIVO' WHERE id = $1", [u.userId]);

      expect((await chamar(rota, u.token)).status).toBe(401);
    });

    it('vínculo de outro usuário responde 401', async () => {
      const dono = await usuario(tenantA, ['catalog.manage']);
      const outro = await usuario(tenantA, []);
      const token = await tokens.issue({
        userId: outro.userId,
        tenantId: tenantA,
        membershipId: dono.membershipId,
      });

      expect((await chamar(rota, token)).status).toBe(401);
    });

    it('vínculo de outro tenant responde 401', async () => {
      const u = await usuario(tenantA, ['catalog.manage']);
      const token = await tokens.issue({
        userId: u.userId,
        tenantId: tenantB,
        membershipId: u.membershipId,
      });

      expect((await chamar(rota, token)).status).toBe(401);
    });

    it('revogar o perfil vale na hora, sem esperar o token expirar', async () => {
      const u = await usuario(tenantA, ['catalog.manage']);
      expect((await chamar(rota, u.token)).status).toBe(200);

      await db.owner.query('DELETE FROM membership_profiles WHERE membership_id = $1', [
        u.membershipId,
      ]);

      expect((await chamar(rota, u.token)).status).toBe(403);
    });
  });
});
