import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  CreatedInvitationView,
  InvitationView,
  MemberView,
  PermissionCode,
} from '@taxon/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

interface Pagina<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

interface Sessao {
  readonly token: string;
  readonly membershipId: string;
  readonly userId: string;
}

const SENHA = 'cavalo bateria grampo';

describe('[RN-IDN-08] convites e usuários do laboratório', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;

  const http = () => request(app.getHttpServer());

  const emitir = (userId: string, tenantId: string, membershipId: string) =>
    app.get(AccessTokenService).issue({ userId, tenantId, membershipId });

  /** Vínculo LAB com um perfil TENANT contendo as permissões dadas. */
  async function sessao(tenant: string, permissoes: readonly PermissionCode[]): Promise<Sessao> {
    const membershipId = await f.membership(tenant);
    const { rows } = await db.owner.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [membershipId],
    );
    const userId = rows[0]?.user_id ?? '';
    const perfil = await f.accessProfile(tenant, 'LAB');
    for (const code of permissoes) {
      await f.grantPermission(tenant, perfil, code);
    }
    await f.assignProfile(tenant, membershipId, perfil, { scope_type: 'TENANT' });
    return { token: await emitir(userId, tenant, membershipId), membershipId, userId };
  }

  const enviar = (
    metodo: 'get' | 'post' | 'patch',
    url: string,
    token: string | undefined,
    corpo?: Record<string, unknown>,
  ) => {
    const cliente = http();
    const req = cliente[metodo](url);
    if (token !== undefined) {
      req.set('Authorization', `Bearer ${token}`);
    }
    return corpo === undefined ? req : req.send(corpo);
  };

  async function perfilComPermissoes(
    tenant: string,
    permissoes: readonly PermissionCode[],
    audiencia: 'LAB' | 'CLINIC' = 'LAB',
  ): Promise<string> {
    const perfil = await f.accessProfile(tenant, audiencia);
    for (const code of permissoes) {
      await f.grantPermission(tenant, perfil, code);
    }
    return perfil;
  }

  const ADMIN: readonly PermissionCode[] = ['user.manage', 'order.read'];

  /** Gerente convida `email` com um perfil de `order.read`; devolve o convite criado. */
  async function convidar(tenant: string, email = 'fulana@lab.com') {
    const gerente = await sessao(tenant, ADMIN);
    const perfil = await perfilComPermissoes(tenant, ['order.read']);
    const resposta = await enviar('post', '/invitations', gerente.token, {
      email,
      memberType: 'LAB',
      profiles: [{ profileId: perfil, scopeType: 'TENANT' }],
    });
    return { gerente, perfil, resposta, convite: resposta.body as CreatedInvitationView };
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

  describe('convite', () => {
    it('cria convite pendente e devolve o token uma única vez', async () => {
      const tenant = await f.tenant();

      const { resposta, perfil } = await convidar(tenant, 'Fulana@Lab.com');

      expect(resposta.status).toBe(201);
      expect(resposta.body).toEqual({
        id: expect.any(String) as string,
        email: 'fulana@lab.com',
        memberType: 'LAB',
        profiles: [{ profileId: perfil, scopeType: 'TENANT' }],
        status: 'PENDENTE',
        expiresAt: expect.any(String) as string,
        createdAt: expect.any(String) as string,
        token: expect.stringMatching(/^[\w-]{43}$/) as string,
      });
    });

    it('guarda só o hash do token e registra o evento na outbox, sem dado pessoal', async () => {
      const { convite } = await convidar(await f.tenant());

      const { rows: convites } = await db.owner.query<{ token_hash: string }>(
        'SELECT token_hash FROM user_invitations WHERE id = $1',
        [convite.id],
      );
      const { rows: eventos } = await db.owner.query<{ type: string; payload: unknown }>(
        'SELECT type, payload FROM domain_events WHERE aggregate_id = $1',
        [convite.id],
      );
      expect(convites[0]?.token_hash).not.toBe(convite.token);
      expect(eventos).toEqual([{ type: 'UserInvited', payload: { invitationId: convite.id } }]);
    });

    it('a auditoria do convite não guarda o e-mail', async () => {
      const { convite } = await convidar(await f.tenant(), 'segredo@lab.com');

      const { rows } = await db.owner.query<{ new_data: unknown }>(
        "SELECT new_data FROM audit_logs WHERE entity_id = $1 AND action = 'CREATE'",
        [convite.id],
      );
      expect(JSON.stringify(rows)).not.toContain('segredo');
      expect(rows).toHaveLength(1);
    });

    it('lista os convites do tenant sem o token', async () => {
      const tenant = await f.tenant();
      const { gerente, convite } = await convidar(tenant);

      const resposta = await enviar('get', '/invitations', gerente.token);

      expect(resposta.status).toBe(200);
      const itens = (resposta.body as Pagina<InvitationView>).items;
      expect(itens.map((c) => c.id)).toEqual([convite.id]);
      expect(itens[0]).not.toHaveProperty('token');
    });

    it('[RN-PRM-11] recusa convidar com perfil que quem convida não poderia conceder', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, ADMIN);
      const perfil = await perfilComPermissoes(tenant, ['report.sign']);

      const resposta = await enviar('post', '/invitations', gerente.token, {
        email: 'rt@lab.com',
        memberType: 'LAB',
        profiles: [{ profileId: perfil, scopeType: 'TENANT' }],
      });

      expect(resposta.status).toBe(403);
      expect(resposta.body).toMatchObject({ code: 'PERMISSION_NOT_GRANTABLE' });
    });

    it('[RN-PRM-05] recusa perfil de laboratório em convite de clínica', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, ADMIN);
      const perfil = await perfilComPermissoes(tenant, ['order.read']);

      const resposta = await enviar('post', '/invitations', gerente.token, {
        email: 'vet@clinica.com',
        memberType: 'CLINIC',
        profiles: [{ profileId: perfil, scopeType: 'TENANT' }],
      });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'PROFILE_AUDIENCE_MISMATCH' });
    });

    it('recusa convidar quem já é membro do laboratório', async () => {
      const tenant = await f.tenant();
      const membro = await sessao(tenant, []);
      const { rows } = await db.owner.query<{ email: string }>(
        'SELECT email FROM users WHERE id = $1',
        [membro.userId],
      );

      const { resposta } = await convidar(tenant, rows[0]?.email ?? '');

      expect(resposta.status).toBe(409);
      expect(resposta.body).toMatchObject({ code: 'ALREADY_MEMBER' });
    });

    it('recusa um segundo convite pendente para o mesmo e-mail', async () => {
      const tenant = await f.tenant();
      await convidar(tenant);

      const { resposta } = await convidar(tenant);

      expect(resposta.status).toBe(409);
      expect(resposta.body).toMatchObject({ code: 'INVITATION_PENDING' });
    });

    it('revoga convite pendente; revogar de novo dá 409', async () => {
      const tenant = await f.tenant();
      const { gerente, convite } = await convidar(tenant);

      const revogado = await enviar('post', `/invitations/${convite.id}/revoke`, gerente.token);
      const deNovo = await enviar('post', `/invitations/${convite.id}/revoke`, gerente.token);

      expect(revogado.status).toBe(200);
      expect(revogado.body).toMatchObject({ status: 'REVOGADO' });
      expect(deNovo.status).toBe(409);
      expect(deNovo.body).toMatchObject({ code: 'INVITATION_NOT_PENDING' });
    });

    it('convite de outro tenant responde 404', async () => {
      const { convite } = await convidar(await f.tenant());
      const gerente = await sessao(await f.tenant(), ADMIN);

      const resposta = await enviar('post', `/invitations/${convite.id}/revoke`, gerente.token);

      expect(resposta.status).toBe(404);
    });

    it('convidar exige user.manage', async () => {
      const tenant = await f.tenant();
      const semPermissao = await sessao(tenant, ['order.read']);

      expect((await enviar('get', '/invitations', semPermissao.token)).status).toBe(403);
    });
  });

  describe('aceite por quem ainda não tem conta', () => {
    const aceitar = (token: string, extra: Record<string, unknown> = {}) =>
      enviar('post', '/invitations/accept', undefined, {
        token,
        name: 'Fulana de Tal',
        password: SENHA,
        ...extra,
      });

    it('cria a conta e o vínculo com os perfis do convite; o login passa a funcionar', async () => {
      const tenant = await f.tenant();
      const { convite, perfil } = await convidar(tenant, 'nova@lab.com');

      const resposta = await aceitar(convite.token);

      expect(resposta.status).toBe(201);
      const { rows } = await db.owner.query<{ member_type: string; profile_id: string }>(
        `SELECT m.member_type, mp.profile_id
           FROM users u
           JOIN memberships m ON m.user_id = u.id
           JOIN membership_profiles mp ON mp.membership_id = m.id
          WHERE u.email = 'nova@lab.com' AND m.tenant_id = $1`,
        [tenant],
      );
      expect(rows).toEqual([{ member_type: 'LAB', profile_id: perfil }]);
      const login = await enviar('post', '/auth/login', undefined, {
        email: 'nova@lab.com',
        password: SENHA,
      });
      expect(login.status).toBe(200);
    });

    it('o aceite é auditado em nome do convidado, atribuído ao convite', async () => {
      const tenant = await f.tenant();
      const { convite } = await convidar(tenant, 'auditada@lab.com');

      await aceitar(convite.token);

      const { rows } = await db.owner.query<Record<string, unknown>>(
        `SELECT a.entity_name, a.action, a.permission_used, a.scope_used,
                a.actor_user_id = u.id AS do_convidado,
                a.actor_membership_id = m.id AS do_vinculo_novo
           FROM audit_logs a
           JOIN users u ON u.email = 'auditada@lab.com'
           JOIN memberships m ON m.user_id = u.id AND m.tenant_id = a.tenant_id
          WHERE a.tenant_id = $1 AND a.entity_id = $2 AND a.action = 'ACCEPT'`,
        [tenant, convite.id],
      );
      expect(rows).toEqual([
        {
          entity_name: 'user_invitation',
          action: 'ACCEPT',
          permission_used: null,
          scope_used: [{ type: 'INVITATION', invitationId: convite.id }],
          do_convidado: true,
          do_vinculo_novo: true,
        },
      ]);
    });

    it('o convite aceito não serve de novo', async () => {
      const { convite } = await convidar(await f.tenant(), 'uma-vez@lab.com');
      await aceitar(convite.token);

      const deNovo = await aceitar(convite.token);

      expect(deNovo.status).toBe(409);
      expect(deNovo.body).toMatchObject({ code: 'INVITATION_NOT_PENDING' });
    });

    it('convite revogado não pode ser aceito', async () => {
      const tenant = await f.tenant();
      const { gerente, convite } = await convidar(tenant, 'revogada@lab.com');
      await enviar('post', `/invitations/${convite.id}/revoke`, gerente.token);

      expect((await aceitar(convite.token)).status).toBe(409);
    });

    it('token desconhecido responde 404', async () => {
      const resposta = await aceitar('token-que-nao-existe');

      expect(resposta.status).toBe(404);
      expect(resposta.body).toMatchObject({ code: 'INVITATION_NOT_FOUND' });
    });

    it('e-mail que já tem conta precisa entrar e aceitar como membro', async () => {
      const email = 'ja-tem@lab.com';
      await f.user({ email });
      const { convite } = await convidar(await f.tenant(), email);

      const resposta = await aceitar(convite.token);

      expect(resposta.status).toBe(409);
      expect(resposta.body).toMatchObject({ code: 'ACCOUNT_EXISTS' });
    });

    it('recusa senha curta com 400', async () => {
      const { convite } = await convidar(await f.tenant(), 'curta@lab.com');

      expect((await aceitar(convite.token, { password: 'curta' })).status).toBe(400);
    });
  });

  describe('aceite por quem já tem conta', () => {
    /** Usuário com vínculo em outro laboratório e sessão lá. */
    async function membroDeOutroLab(email: string): Promise<string> {
      const outro = await f.tenant();
      const userId = await f.user({ email });
      const { rows } = await db.owner.query<{ id: string }>(
        `INSERT INTO memberships (tenant_id, id, user_id, member_type)
         VALUES ($1, gen_random_uuid(), $2, 'LAB') RETURNING id`,
        [outro, userId],
      );
      return await emitir(userId, outro, rows[0]?.id ?? '');
    }

    it('ganha o vínculo no novo laboratório', async () => {
      const email = 'medica@lab.com';
      const token = await membroDeOutroLab(email);
      const tenant = await f.tenant();
      const { convite } = await convidar(tenant, email);

      const resposta = await enviar('post', '/invitations/accept-as-member', token, {
        token: convite.token,
      });

      expect(resposta.status).toBe(201);
      const { rows } = await db.owner.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM memberships m JOIN users u ON u.id = m.user_id
          WHERE u.email = $1 AND m.tenant_id = $2`,
        [email, tenant],
      );
      expect(rows).toEqual([{ n: 1 }]);
    });

    it('recusa quem está logado com outro e-mail', async () => {
      const token = await membroDeOutroLab('outra-pessoa@lab.com');
      const { convite } = await convidar(await f.tenant(), 'convidada@lab.com');

      const resposta = await enviar('post', '/invitations/accept-as-member', token, {
        token: convite.token,
      });

      expect(resposta.status).toBe(403);
      expect(resposta.body).toMatchObject({ code: 'INVITATION_EMAIL_MISMATCH' });
    });
  });

  describe('usuários do laboratório', () => {
    it('lista os membros com nome, e-mail e tipo do vínculo', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, ADMIN);

      const resposta = await enviar('get', '/users', gerente.token);

      expect(resposta.status).toBe(200);
      expect((resposta.body as Pagina<MemberView>).items).toEqual([
        {
          membershipId: gerente.membershipId,
          userId: gerente.userId,
          name: expect.any(String) as string,
          email: expect.any(String) as string,
          memberType: 'LAB',
          status: 'ATIVO',
        },
      ]);
    });

    it('desativar o vínculo corta o acesso na hora', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, ADMIN);
      const alvo = await sessao(tenant, ['order.read']);

      const resposta = await enviar('patch', `/users/${alvo.membershipId}`, gerente.token, {
        status: 'INATIVO',
      });

      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ status: 'INATIVO' });
      expect((await enviar('get', '/me', alvo.token)).status).toBe(401);
    });

    it('ninguém desativa o próprio vínculo', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, ADMIN);

      const resposta = await enviar('patch', `/users/${gerente.membershipId}`, gerente.token, {
        status: 'INATIVO',
      });

      expect(resposta.status).toBe(403);
      expect(resposta.body).toMatchObject({ code: 'OWN_MEMBERSHIP_LOCKED' });
    });

    it('[RN-PRM-11] reativar exige poder conceder os perfis do vínculo', async () => {
      const tenant = await f.tenant();
      const gerente = await sessao(tenant, ADMIN);
      const alvo = await sessao(tenant, ['report.sign']);
      await db.owner.query("UPDATE memberships SET status = 'INATIVO' WHERE id = $1", [
        alvo.membershipId,
      ]);

      const resposta = await enviar('patch', `/users/${alvo.membershipId}`, gerente.token, {
        status: 'ATIVO',
      });

      expect(resposta.status).toBe(403);
      expect(resposta.body).toMatchObject({ code: 'PERMISSION_NOT_GRANTABLE' });
    });

    it('vínculo de outro tenant responde 404', async () => {
      const gerente = await sessao(await f.tenant(), ADMIN);
      const alheio = await f.membership(await f.tenant());

      const resposta = await enviar('patch', `/users/${alheio}`, gerente.token, {
        status: 'INATIVO',
      });

      expect(resposta.status).toBe(404);
    });
  });
});
