import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { ProfileId } from '@taxon/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/core/audit/audit.service.js';
import { Mutation } from '../../src/core/audit/mutation.decorator.js';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { AuthModule } from '../../src/core/auth/auth.module.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { RequestContext } from '../../src/core/context/request-context.js';
import { CoreModule } from '../../src/core/core.module.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { UnitOfWork } from '../../src/core/db/unit-of-work.js';
import { MutationFixtureModule } from '../fixtures/mutations/mutation-fixture.module.js';
import { testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

interface LinhaDeAuditoria {
  entity_name: string;
  entity_id: string;
  action: string;
  actor_user_id: string | null;
  actor_membership_id: string | null;
  permission_used: string | null;
  granting_profiles: unknown;
  scope_used: unknown;
  credential_snapshot: unknown;
  old_data: unknown;
  new_data: unknown;
  request_id: string | null;
  ip: string | null;
  user_agent: string | null;
  occurred_at: Date;
}

@Mutation({ entity: 'lab_report', action: 'SIGN' })
class AssinaturaFicticia {}

describe('auditoria das mutações (PLANEJAMENTO §6.5 e §13)', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;
  let tokens: AccessTokenService;

  const http = () => request(app.getHttpServer());

  /** Vínculo LAB com um perfil por item de `perfis` (escopo e permissões). */
  async function usuario(
    tenant: string,
    perfis: readonly { scope: Record<string, unknown>; permissoes: readonly string[] }[],
  ) {
    const membershipId = await f.membership(tenant);
    const { rows } = await db.owner.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [membershipId],
    );
    const userId = rows[0]?.user_id ?? '';
    const ids: string[] = [];
    for (const p of perfis) {
      const perfil = await f.accessProfile(tenant, 'LAB');
      for (const code of p.permissoes) {
        await f.grantPermission(tenant, perfil, code);
      }
      await f.assignProfile(tenant, membershipId, perfil, p.scope);
      ids.push(perfil);
    }
    const token = await tokens.issue({ userId, tenantId: tenant, membershipId });
    return { userId, membershipId, token, perfis: ids };
  }

  const renomear = (token: string, unidade: string, nome: string) =>
    http()
      .post(`/fx-mutacao/unidades/${unidade}/nome`)
      .set('Authorization', `Bearer ${token}`)
      .set('User-Agent', 'teste-auditoria/1.0')
      .send({ name: nome });

  const linhas = async (tenant: string) =>
    (
      await db.owner.query<LinhaDeAuditoria>(
        'SELECT * FROM audit_logs WHERE tenant_id = $1 ORDER BY seq',
        [tenant],
      )
    ).rows;

  const nomeDaUnidade = async (unidade: string) =>
    (await db.owner.query<{ name: string }>('SELECT name FROM lab_units WHERE id = $1', [unidade]))
      .rows[0]?.name;

  beforeAll(async () => {
    db = await createTestDatabase();
    await syncPermissions(db.owner);
    f = new DbFixtures(db.owner);
    const ref = await Test.createTestingModule({
      imports: [CoreModule, AuthModule, MutationFixtureModule],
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

  describe('[RN-AUD-05] atribuição', () => {
    it('registra ator, permissão, perfis concedentes, escopo, request id, IP e user agent', async () => {
      const tenant = await f.tenant();
      const unidade = await f.labUnit(tenant, { name: 'Antigo' });
      const u = await usuario(tenant, [
        { scope: { scope_type: 'TENANT' }, permissoes: ['lab_unit.manage'] },
        {
          scope: { scope_type: 'LAB_UNIT', lab_unit_id: unidade },
          permissoes: ['lab_unit.manage'],
        },
        { scope: { scope_type: 'TENANT' }, permissoes: ['catalog.manage'] },
      ]);

      const resposta = await renomear(u.token, unidade, 'Novo');

      expect(resposta.status).toBe(204);
      const [linha, ...resto] = await linhas(tenant);
      expect(resto).toEqual([]);
      expect(linha).toMatchObject({
        entity_name: 'lab_unit',
        entity_id: unidade,
        action: 'UPDATE',
        actor_user_id: u.userId,
        actor_membership_id: u.membershipId,
        permission_used: 'lab_unit.manage',
        old_data: { name: 'Antigo' },
        new_data: { name: 'Novo' },
        request_id: resposta.headers['x-request-id'],
        user_agent: 'teste-auditoria/1.0',
        credential_snapshot: null,
      });
      expect(linha?.ip).toMatch(/^(::ffff:)?127\.0\.0\.1$/);
      const { rows: concedentes } = await db.owner.query<{ id: ProfileId; name: string }>(
        'SELECT id, name FROM access_profiles WHERE id = ANY($1) ORDER BY id',
        [[u.perfis[0], u.perfis[1]]],
      );
      expect(linha?.granting_profiles).toEqual(concedentes);
      expect(linha?.scope_used).toEqual([
        { type: 'TENANT' },
        { type: 'LAB_UNIT', labUnitId: unidade },
      ]);
    });

    it('o request id é gerado no servidor, ignorando o enviado pelo cliente', async () => {
      const tenant = await f.tenant();
      const unidade = await f.labUnit(tenant);
      const u = await usuario(tenant, [
        { scope: { scope_type: 'TENANT' }, permissoes: ['lab_unit.manage'] },
      ]);

      const resposta = await renomear(u.token, unidade, 'Outro').set('X-Request-Id', 'forjado');

      const recebido = resposta.headers['x-request-id'];
      expect(recebido).toMatch(/^[0-9a-f-]{36}$/);
      expect((await linhas(tenant))[0]?.request_id).toBe(recebido);
    });

    it('grava o snapshot da credencial quando a mutação o informa (assinatura)', async () => {
      const tenant = await f.tenant();
      const u = await usuario(tenant, []);
      const credencial = { council: 'CRMV', state: 'SP', number: '12345' };

      await app.get(RequestContext).run(
        {
          requestId: '0190a000-0000-7000-8000-0000000000aa',
          ip: '10.0.0.1',
          userAgent: undefined,
          actor: { userId: u.userId, tenantId: tenant, membershipId: u.membershipId },
          authorization: { permission: 'report.sign', grantingProfiles: [], scopesUsed: [] },
        },
        () =>
          app.get(UnitOfWork).run((tx) =>
            app.get(AuditService).record(tx, new AssinaturaFicticia(), {
              entityId: '0190a000-0000-7000-8000-0000000000bb',
              credentialSnapshot: credencial,
            }),
          ),
      );

      expect((await linhas(tenant))[0]).toMatchObject({
        entity_name: 'lab_report',
        action: 'SIGN',
        credential_snapshot: credencial,
        ip: '10.0.0.1',
      });
    });

    it('sem a decisão de autorização no contexto, a auditoria recusa gravar', async () => {
      const tenant = await f.tenant();
      const u = await usuario(tenant, []);

      const gravacao = app.get(RequestContext).run(
        {
          requestId: '0190a000-0000-7000-8000-0000000000cc',
          ip: undefined,
          userAgent: undefined,
          actor: { userId: u.userId, tenantId: tenant, membershipId: u.membershipId },
        },
        () =>
          app.get(UnitOfWork).run((tx) =>
            app.get(AuditService).record(tx, new AssinaturaFicticia(), {
              entityId: '0190a000-0000-7000-8000-0000000000dd',
            }),
          ),
      );

      await expect(gravacao).rejects.toThrow();
      expect(await linhas(tenant)).toEqual([]);
    });
  });

  describe('proteções contra uso errado da auditoria', () => {
    it('classe sem @Mutation não grava auditoria', async () => {
      const tenant = await f.tenant();
      const u = await usuario(tenant, []);

      const gravacao = app.get(RequestContext).run(
        {
          requestId: '0190a000-0000-7000-8000-0000000000ee',
          ip: undefined,
          userAgent: undefined,
          actor: { userId: u.userId, tenantId: tenant, membershipId: u.membershipId },
          authorization: { permission: 'lab_unit.manage', grantingProfiles: [], scopesUsed: [] },
        },
        () =>
          app
            .get(UnitOfWork)
            .run((tx) => app.get(AuditService).record(tx, {}, { entityId: tenant })),
      );

      await expect(gravacao).rejects.toThrow('não é um caso de uso @Mutation');
      expect(await linhas(tenant)).toEqual([]);
    });

    it('a unidade de trabalho não abre transação fora de requisição autenticada', async () => {
      const semAtor = app
        .get(RequestContext)
        .run({ requestId: 'r', ip: undefined, userAgent: undefined }, () =>
          app.get(UnitOfWork).run(() => Promise.resolve('não deveria rodar')),
        );

      await expect(semAtor).rejects.toThrow('fora de uma requisição autenticada');
      await expect(
        app.get(UnitOfWork).run(() => Promise.resolve('não deveria rodar')),
      ).rejects.toThrow('fora de uma requisição autenticada');
    });
  });

  describe('[RN-AUD-04] horário do servidor', () => {
    it('occurred_at fica a menos de 1 s do relógio do banco', async () => {
      const tenant = await f.tenant();
      const unidade = await f.labUnit(tenant);
      const u = await usuario(tenant, [
        { scope: { scope_type: 'TENANT' }, permissoes: ['lab_unit.manage'] },
      ]);

      await renomear(u.token, unidade, 'Agora');
      const { rows } = await db.owner.query<{ agora: Date }>('SELECT now() AS agora');

      const gravado = (await linhas(tenant))[0]?.occurred_at.getTime() ?? 0;
      expect(Math.abs(gravado - (rows[0]?.agora.getTime() ?? 0))).toBeLessThan(1_000);
    });
  });

  describe('[RN-AUD-03] atomicidade', () => {
    it('falha no insert da auditoria desfaz a mudança de domínio', async () => {
      await db.owner.query(`
        CREATE FUNCTION falha_forcada() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'falha forçada na auditoria'; END $$;
        CREATE TRIGGER falha_forcada BEFORE INSERT ON audit_logs FOR EACH ROW
          WHEN (NEW.new_data->>'name' = 'FALHA-AUDITORIA') EXECUTE FUNCTION falha_forcada();`);
      const tenant = await f.tenant();
      const unidade = await f.labUnit(tenant, { name: 'Intacta' });
      const u = await usuario(tenant, [
        { scope: { scope_type: 'TENANT' }, permissoes: ['lab_unit.manage'] },
      ]);

      const resposta = await renomear(u.token, unidade, 'FALHA-AUDITORIA');

      expect(resposta.status).toBe(500);
      expect(await nomeDaUnidade(unidade)).toBe('Intacta');
      expect(await linhas(tenant)).toEqual([]);
    });
  });
});
