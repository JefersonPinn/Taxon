import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { CredentialView, Page, PermissionCode } from '@taxon/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

interface Sessao {
  readonly token: string;
  readonly membershipId: string;
  readonly userId: string;
}

const MOTIVO = 'Registro cancelado no conselho regional';

describe('[RN-PRM-12] credenciais profissionais', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;
  let n = 0;

  const usuarioDo = async (membershipId: string): Promise<string> => {
    const { rows } = await db.owner.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [membershipId],
    );
    return rows[0]?.user_id ?? '';
  };

  async function sessao(tenant: string, permissoes: readonly PermissionCode[]): Promise<Sessao> {
    const membershipId = await f.membership(tenant);
    const userId = await usuarioDo(membershipId);
    const perfil = await f.accessProfile(tenant, 'LAB');
    for (const code of permissoes) {
      await f.grantPermission(tenant, perfil, code);
    }
    await f.assignProfile(tenant, membershipId, perfil, { scope_type: 'TENANT' });
    const token = await app
      .get(AccessTokenService)
      .issue({ userId, tenantId: tenant, membershipId });
    return { token, membershipId, userId };
  }

  const enviar = (
    metodo: 'get' | 'post',
    url: string,
    token: string,
    corpo?: Record<string, unknown>,
  ) => {
    const req = request(app.getHttpServer())[metodo](url).set('Authorization', `Bearer ${token}`);
    return corpo === undefined ? req : req.send(corpo);
  };

  const GERENTE: readonly PermissionCode[] = ['user.manage', 'credential.verify'];

  /** Gerente cadastra credencial para um vínculo novo do tenant. */
  async function cadastrar(tenant: string, gerente: Sessao) {
    const vinculo = await f.membership(tenant);
    n += 1;
    const resposta = await enviar('post', '/credentials', gerente.token, {
      membershipId: vinculo,
      uf: 'sp',
      number: `${String(4000 + n)}-1`,
      title: 'Médica-veterinária',
    });
    return { vinculo, resposta, credencial: resposta.body as CredentialView };
  }

  beforeAll(async () => {
    db = await createTestDatabase();
    await syncPermissions(db.owner);
    f = new DbFixtures(db.owner);
    const ref = await Test.createTestingModule({ imports: [AppModule] })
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

  describe('cadastro', () => {
    it('cadastra credencial PENDENTE para um usuário do laboratório', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, GERENTE);

      const { vinculo, resposta } = await cadastrar(tenant, gerente);

      expect(resposta.status).toBe(201);
      expect(resposta.body).toEqual({
        id: expect.any(String) as string,
        membershipId: vinculo,
        userId: await usuarioDo(vinculo),
        userName: expect.any(String) as string,
        council: 'CRMV',
        uf: 'SP',
        number: expect.stringMatching(/^\d+$/) as string,
        title: 'Médica-veterinária',
        status: 'PENDENTE',
        verifiedAt: null,
        validUntil: null,
      });
    });

    it('recusa número já cadastrado no mesmo conselho e UF', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, GERENTE);
      const { credencial } = await cadastrar(tenant, gerente);

      const resposta = await enviar('post', '/credentials', gerente.token, {
        membershipId: await f.membership(tenant),
        uf: 'SP',
        number: credencial.number,
      });

      expect(resposta.status).toBe(409);
      expect(resposta.body).toMatchObject({ code: 'CREDENTIAL_NUMBER_TAKEN' });
    });

    it('vínculo de outro tenant responde 422', async () => {
      const gerente = await sessao(await f.tenant(), GERENTE);

      const resposta = await enviar('post', '/credentials', gerente.token, {
        membershipId: await f.membership(await f.tenant()),
        uf: 'SP',
        number: '999',
      });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'CREDENTIAL_MEMBERSHIP_NOT_FOUND' });
    });

    it('cadastrar exige user.manage', async () => {
      const tenant = await f.tenant();
      const verificador = await sessao(tenant, ['credential.verify']);

      const resposta = await enviar('post', '/credentials', verificador.token, {
        membershipId: await f.membership(tenant),
        uf: 'SP',
        number: '123',
      });

      expect(resposta.status).toBe(403);
    });
  });

  describe('verificação e suspensão', () => {
    it('verifica com validade e registra quem e quando, pelo relógio do banco', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, GERENTE);
      const { credencial } = await cadastrar(tenant, gerente);

      const resposta = await enviar('post', `/credentials/${credencial.id}/verify`, gerente.token, {
        validUntil: '2099-12-31',
      });

      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ status: 'VERIFICADA', validUntil: '2099-12-31' });
      const { rows } = await db.owner.query<{ verified_by: string; recente: boolean }>(
        `SELECT verified_by, verified_at > now() - interval '1 minute' AS recente
           FROM professional_credentials WHERE id = $1`,
        [credencial.id],
      );
      expect(rows).toEqual([{ verified_by: gerente.userId, recente: true }]);
    });

    it('verificar de novo renova a validade', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, GERENTE);
      const { credencial } = await cadastrar(tenant, gerente);
      const url = `/credentials/${credencial.id}/verify`;
      await enviar('post', url, gerente.token, { validUntil: '2098-01-01' });

      const resposta = await enviar('post', url, gerente.token, {});

      expect(resposta.body).toMatchObject({ status: 'VERIFICADA', validUntil: null });
    });

    it('recusa validade já vencida', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, GERENTE);
      const { credencial } = await cadastrar(tenant, gerente);

      const resposta = await enviar('post', `/credentials/${credencial.id}/verify`, gerente.token, {
        validUntil: '2020-01-01',
      });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'CREDENTIAL_VALIDITY_PAST' });
    });

    it('suspende com motivo gravado na auditoria; suspender de novo dá 409', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, GERENTE);
      const { credencial } = await cadastrar(tenant, gerente);
      const url = `/credentials/${credencial.id}/suspend`;

      const suspensa = await enviar('post', url, gerente.token, { reason: MOTIVO });
      const deNovo = await enviar('post', url, gerente.token, { reason: MOTIVO });

      expect(suspensa.status).toBe(200);
      expect(suspensa.body).toMatchObject({ status: 'SUSPENSA' });
      expect(deNovo.status).toBe(409);
      expect(deNovo.body).toMatchObject({ code: 'CREDENTIAL_INVALID_TRANSITION' });
      const { rows } = await db.owner.query<{ action: string; reason: string }>(
        `SELECT action, reason FROM audit_logs
          WHERE entity_id = $1 AND entity_name = 'professional_credential' AND action = 'SUSPEND'`,
        [credencial.id],
      );
      expect(rows).toEqual([{ action: 'SUSPEND', reason: MOTIVO }]);
    });

    it('credencial suspensa pode ser verificada de novo', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, GERENTE);
      const { credencial } = await cadastrar(tenant, gerente);
      await enviar('post', `/credentials/${credencial.id}/suspend`, gerente.token, {
        reason: MOTIVO,
      });

      const resposta = await enviar(
        'post',
        `/credentials/${credencial.id}/verify`,
        gerente.token,
        {},
      );

      expect(resposta.body).toMatchObject({ status: 'VERIFICADA' });
    });

    it.each([
      ['verify', {}],
      ['suspend', { reason: MOTIVO }],
    ])('ninguém faz %s na própria credencial', async (acao, corpo) => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, GERENTE);
      const propria = await f.credential(tenant, gerente.userId, { status: 'PENDENTE' });

      const resposta = await enviar(
        'post',
        `/credentials/${propria}/${acao}`,
        gerente.token,
        corpo,
      );

      expect(resposta.status).toBe(403);
      expect(resposta.body).toMatchObject({ code: 'OWN_CREDENTIAL_LOCKED' });
    });

    it('credencial de outro tenant responde 404', async () => {
      const outro = await f.tenant();
      const alheia = await f.credential(outro, await f.user(), { status: 'PENDENTE' });
      const gerente = await sessao(await f.tenant(), GERENTE);

      const resposta = await enviar('post', `/credentials/${alheia}/verify`, gerente.token, {});

      expect(resposta.status).toBe(404);
    });

    it('verificar exige credential.verify', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, GERENTE);
      const { credencial } = await cadastrar(tenant, gerente);
      const semPermissao = await sessao(tenant, ['user.manage']);

      const resposta = await enviar(
        'post',
        `/credentials/${credencial.id}/verify`,
        semPermissao.token,
        {},
      );

      expect(resposta.status).toBe(403);
    });
  });

  describe('listagem', () => {
    it('mostra EXPIRADA quando a validade passou e filtra por vínculo', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, GERENTE);
      const vinculo = await f.membership(tenant);
      const vencida = await f.credential(tenant, await usuarioDo(vinculo), {
        valid_until: '2020-01-01',
      });
      await cadastrar(tenant, gerente);

      const resposta = await enviar('get', `/credentials?membershipId=${vinculo}`, gerente.token);

      expect(resposta.status).toBe(200);
      const itens = (resposta.body as Page<CredentialView>).items;
      expect(itens.map((c) => [c.id, c.status])).toEqual([[vencida, 'EXPIRADA']]);
    });

    it('traz o nome do profissional para quem só verifica credenciais', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, GERENTE);
      const verificador = await sessao(tenant, ['credential.verify']);
      const { vinculo } = await cadastrar(tenant, gerente);
      const { rows } = await db.owner.query<{ name: string }>(
        'SELECT u.name FROM users u JOIN memberships m ON m.user_id = u.id WHERE m.id = $1',
        [vinculo],
      );

      const resposta = await enviar(
        'get',
        `/credentials?membershipId=${vinculo}`,
        verificador.token,
      );

      expect(resposta.status).toBe(200);
      const [credencial] = (resposta.body as Page<CredentialView>).items;
      expect(credencial?.userName).toBe(rows[0]?.name);
      expect(credencial?.userName).toBeTruthy();
    });
  });
});
