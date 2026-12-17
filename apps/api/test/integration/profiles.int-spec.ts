import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { MembershipProfileView, PermissionCode, ProfileView } from '@taxon/shared';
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
}

describe('perfis de acesso e atribuições', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;

  const http = () => request(app.getHttpServer());

  /** Vínculo LAB com um perfil TENANT contendo as permissões dadas. */
  async function sessao(tenant: string, permissoes: readonly PermissionCode[]): Promise<Sessao> {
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
    const token = await app
      .get(AccessTokenService)
      .issue({ userId: rows[0]?.user_id ?? '', tenantId: tenant, membershipId });
    return { token, membershipId };
  }

  const enviar = (
    metodo: 'get' | 'post' | 'patch' | 'put' | 'delete',
    url: string,
    token: string,
    corpo?: Record<string, unknown>,
  ) => {
    const cliente = http();
    const req = cliente[metodo](url).set('Authorization', `Bearer ${token}`);
    return corpo === undefined ? req : req.send(corpo);
  };

  /** Perfil LAB criado direto no banco, com as permissões dadas. */
  async function perfilNoBanco(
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

  describe('perfis', () => {
    const GESTOR: readonly PermissionCode[] = ['profile.manage', 'order.read', 'sample.receive'];

    it('cria perfil com as permissões, devolvendo-as em ordem', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, GESTOR);

      const resposta = await enviar('post', '/profiles', token, {
        name: 'Recepção',
        audience: 'LAB',
        permissions: ['sample.receive', 'order.read'],
      });

      expect(resposta.status).toBe(201);
      expect(resposta.body).toEqual({
        id: expect.any(String) as string,
        name: 'Recepção',
        audience: 'LAB',
        templateKey: null,
        isActive: true,
        permissions: ['order.read', 'sample.receive'],
      });
    });

    it('lista os perfis do tenant com as permissões', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, GESTOR);
      await enviar('post', '/profiles', token, {
        name: 'Recepção',
        audience: 'LAB',
        permissions: ['order.read'],
      });

      const resposta = await enviar('get', '/profiles', token);

      expect(resposta.status).toBe(200);
      expect((resposta.body as Pagina<ProfileView>).items).toContainEqual(
        expect.objectContaining({ name: 'Recepção', permissions: ['order.read'] }),
      );
    });

    it('nome é único no tenant', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, GESTOR);
      const corpo = { name: 'Recepção', audience: 'LAB', permissions: ['order.read'] };
      await enviar('post', '/profiles', token, corpo);

      const resposta = await enviar('post', '/profiles', token, corpo);

      expect(resposta.status).toBe(409);
      expect(resposta.body).toMatchObject({ code: 'PROFILE_NAME_TAKEN' });
    });

    it('[RN-PRM-05] recusa permissão de outra audiência com 422', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, [...GESTOR, 'clinic.manage']);

      const resposta = await enviar('post', '/profiles', token, {
        name: 'Misto',
        audience: 'LAB',
        permissions: ['order.read', 'clinic.order.read'],
      });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'PROFILE_AUDIENCE_MISMATCH' });
    });

    describe('[RN-PRM-11] só concede o que já tem', () => {
      it('recusa criar perfil com permissão que quem cria não tem', async () => {
        const tenant = await f.tenant();
        const { token } = await sessao(tenant, GESTOR);

        const resposta = await enviar('post', '/profiles', token, {
          name: 'RT',
          audience: 'LAB',
          permissions: ['order.read', 'report.sign'],
        });

        expect(resposta.status).toBe(403);
        expect(resposta.body).toMatchObject({ code: 'PERMISSION_NOT_GRANTABLE' });
      });

      it('perfil de clínica exige clinic.manage de quem cria', async () => {
        const tenant = await f.tenant();
        const semClinica = await sessao(tenant, GESTOR);
        const comClinica = await sessao(tenant, [...GESTOR, 'clinic.manage']);
        const corpo = { name: 'Vet', audience: 'CLINIC', permissions: ['clinic.order.read'] };

        expect((await enviar('post', '/profiles', semClinica.token, corpo)).status).toBe(403);
        expect((await enviar('post', '/profiles', comClinica.token, corpo)).status).toBe(201);
      });

      it('recusa acrescentar permissão que quem edita não tem', async () => {
        const tenant = await f.tenant();
        const { token } = await sessao(tenant, GESTOR);
        const perfil = await perfilNoBanco(tenant, ['order.read']);

        const resposta = await enviar('put', `/profiles/${perfil}/permissions`, token, {
          permissions: ['order.read', 'report.sign'],
        });

        expect(resposta.status).toBe(403);
      });

      it('permite manter ou tirar permissão que quem edita não tem', async () => {
        const tenant = await f.tenant();
        const { token } = await sessao(tenant, GESTOR);
        const perfil = await perfilNoBanco(tenant, ['report.sign', 'report.read', 'order.read']);

        const resposta = await enviar('put', `/profiles/${perfil}/permissions`, token, {
          permissions: ['report.sign', 'order.read'],
        });

        expect(resposta.status).toBe(200);
        expect((resposta.body as ProfileView).permissions).toEqual(['order.read', 'report.sign']);
      });

      it('reativar perfil exige ter as permissões dele', async () => {
        const tenant = await f.tenant();
        const { token } = await sessao(tenant, GESTOR);
        const perfil = await perfilNoBanco(tenant, ['report.sign']);
        await db.owner.query('UPDATE access_profiles SET is_active = false WHERE id = $1', [
          perfil,
        ]);

        const resposta = await enviar('patch', `/profiles/${perfil}`, token, { isActive: true });

        expect(resposta.status).toBe(403);
      });
    });

    it('substituir as permissões grava auditoria com a lista anterior e a nova', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, GESTOR);
      const perfil = await perfilNoBanco(tenant, ['order.read']);

      await enviar('put', `/profiles/${perfil}/permissions`, token, {
        permissions: ['sample.receive'],
      });

      const { rows } = await db.owner.query<{ old_data: unknown; new_data: unknown }>(
        "SELECT old_data, new_data FROM audit_logs WHERE entity_id = $1 AND action = 'UPDATE'",
        [perfil],
      );
      expect(rows).toEqual([
        {
          old_data: { permissions: ['order.read'] },
          new_data: { permissions: ['sample.receive'] },
        },
      ]);
    });

    it('renomeia e desativa', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, GESTOR);
      const perfil = await perfilNoBanco(tenant, ['order.read']);

      const resposta = await enviar('patch', `/profiles/${perfil}`, token, {
        name: 'Antigo',
        isActive: false,
      });

      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ name: 'Antigo', isActive: false });
    });

    it('perfil de outro tenant responde 404', async () => {
      const perfil = await perfilNoBanco(await f.tenant(), ['order.read']);
      const { token } = await sessao(await f.tenant(), GESTOR);

      const resposta = await enviar('patch', `/profiles/${perfil}`, token, { isActive: false });

      expect(resposta.status).toBe(404);
      expect(resposta.body).toMatchObject({ code: 'PROFILE_NOT_FOUND' });
    });

    it('exige profile.manage', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, ['user.manage', 'order.read']);

      expect((await enviar('get', '/profiles', token)).status).toBe(403);
    });
  });

  describe('atribuições', () => {
    const ADMIN: readonly PermissionCode[] = ['user.manage', 'order.read', 'clinic.manage'];
    const atribuicoes = (vinculo: string) => `/memberships/${vinculo}/profiles`;

    it('atribui perfil com escopo de unidade e lista as atribuições', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, ADMIN);
      const perfil = await perfilNoBanco(tenant, ['order.read']);
      const unidade = await f.labUnit(tenant);
      const vinculo = await f.membership(tenant);

      const criada = await enviar('post', atribuicoes(vinculo), token, {
        profileId: perfil,
        scopeType: 'LAB_UNIT',
        labUnitId: unidade,
      });
      const lista = await enviar('get', atribuicoes(vinculo), token);

      expect(criada.status).toBe(201);
      expect(lista.body).toEqual([
        {
          id: (criada.body as MembershipProfileView).id,
          profileId: perfil,
          profileName: expect.any(String) as string,
          scopeType: 'LAB_UNIT',
          labUnitId: unidade,
          clinicId: null,
          clinicBranchId: null,
        },
      ]);
    });

    it('a atribuição vale na hora para quem a recebeu', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, [...ADMIN, 'lab_unit.manage']);
      const alvo = await sessao(tenant, []);
      const perfil = await perfilNoBanco(tenant, ['lab_unit.manage']);

      expect((await enviar('get', '/lab-units', alvo.token)).status).toBe(403);
      await enviar('post', atribuicoes(alvo.membershipId), token, {
        profileId: perfil,
        scopeType: 'TENANT',
      });

      expect((await enviar('get', '/lab-units', alvo.token)).status).toBe(200);
    });

    it('remove a atribuição, auditando o que existia', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, ADMIN);
      const perfil = await perfilNoBanco(tenant, ['order.read']);
      const vinculo = await f.membership(tenant);
      const { id } = (
        await enviar('post', atribuicoes(vinculo), token, {
          profileId: perfil,
          scopeType: 'TENANT',
        })
      ).body as MembershipProfileView;

      const resposta = await enviar('delete', `${atribuicoes(vinculo)}/${id}`, token);

      expect(resposta.status).toBe(204);
      expect((await enviar('get', atribuicoes(vinculo), token)).body).toEqual([]);
      const { rows } = await db.owner.query<{ old_data: { profileId: string } }>(
        "SELECT old_data FROM audit_logs WHERE entity_id = $1 AND action = 'DELETE'",
        [id],
      );
      expect(rows.map((r) => r.old_data.profileId)).toEqual([perfil]);
    });

    it('recusa atribuir o mesmo perfil no mesmo escopo duas vezes', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, ADMIN);
      const perfil = await perfilNoBanco(tenant, ['order.read']);
      const vinculo = await f.membership(tenant);
      const corpo = { profileId: perfil, scopeType: 'TENANT' };
      await enviar('post', atribuicoes(vinculo), token, corpo);

      const resposta = await enviar('post', atribuicoes(vinculo), token, corpo);

      expect(resposta.status).toBe(409);
      expect(resposta.body).toMatchObject({ code: 'PROFILE_ALREADY_ASSIGNED' });
    });

    describe('[RN-PRM-11] só concede o que já tem', () => {
      it('recusa atribuir perfil com permissão que quem atribui não tem', async () => {
        const tenant = await f.tenant();
        const { token } = await sessao(tenant, ADMIN);
        const perfil = await perfilNoBanco(tenant, ['order.read', 'report.sign']);

        const resposta = await enviar('post', atribuicoes(await f.membership(tenant)), token, {
          profileId: perfil,
          scopeType: 'TENANT',
        });

        expect(resposta.status).toBe(403);
        expect(resposta.body).toMatchObject({ code: 'PERMISSION_NOT_GRANTABLE' });
      });

      it.each([
        ['atribuir', 'post' as const],
        ['remover', 'delete' as const],
      ])('ninguém pode %s os próprios perfis', async (_acao, metodo) => {
        const tenant = await f.tenant();
        const { token, membershipId } = await sessao(tenant, ADMIN);
        const perfil = await perfilNoBanco(tenant, ['order.read']);
        const { rows } = await db.owner.query<{ id: string }>(
          'SELECT id FROM membership_profiles WHERE membership_id = $1',
          [membershipId],
        );
        const url =
          metodo === 'post'
            ? atribuicoes(membershipId)
            : `${atribuicoes(membershipId)}/${rows[0]?.id ?? ''}`;

        const resposta = await enviar(
          metodo,
          url,
          token,
          metodo === 'post' ? { profileId: perfil, scopeType: 'TENANT' } : undefined,
        );

        expect(resposta.status).toBe(403);
        expect(resposta.body).toMatchObject({ code: 'OWN_PROFILES_LOCKED' });
      });
    });

    it('[RN-PRM-05] recusa perfil de laboratório em vínculo de clínica', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, ADMIN);
      const perfil = await perfilNoBanco(tenant, ['order.read']);

      const resposta = await enviar(
        'post',
        atribuicoes(await f.membership(tenant, 'CLINIC')),
        token,
        {
          profileId: perfil,
          scopeType: 'TENANT',
        },
      );

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'PROFILE_AUDIENCE_MISMATCH' });
    });

    it('[RN-PRM-05] recusa escopo incompatível com a audiência do perfil', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, ADMIN);
      const perfil = await perfilNoBanco(tenant, ['clinic.order.read'], 'CLINIC');

      const resposta = await enviar(
        'post',
        atribuicoes(await f.membership(tenant, 'CLINIC')),
        token,
        {
          profileId: perfil,
          scopeType: 'TENANT',
        },
      );

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'PROFILE_AUDIENCE_MISMATCH' });
    });

    it('atribui perfil de clínica com escopo de filial a vínculo de clínica', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, ADMIN);
      const perfil = await perfilNoBanco(tenant, ['clinic.order.read'], 'CLINIC');
      const filial = await f.branch(tenant, await f.clinic(tenant));

      const resposta = await enviar(
        'post',
        atribuicoes(await f.membership(tenant, 'CLINIC')),
        token,
        {
          profileId: perfil,
          scopeType: 'CLINIC_BRANCH',
          clinicBranchId: filial,
        },
      );

      expect(resposta.status).toBe(201);
    });

    it.each([
      ['perfil inexistente', 'ASSIGNMENT_PROFILE_NOT_FOUND'],
      ['unidade inexistente', 'ASSIGNMENT_SCOPE_NOT_FOUND'],
    ])('recusa %s com 422', async (caso, codigo) => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, ADMIN);
      const perfil = await perfilNoBanco(tenant, ['order.read']);
      const outroTenant = await f.tenant();
      const corpo =
        caso === 'perfil inexistente'
          ? { profileId: await perfilNoBanco(outroTenant, ['order.read']), scopeType: 'TENANT' }
          : { profileId: perfil, scopeType: 'LAB_UNIT', labUnitId: await f.labUnit(outroTenant) };

      const resposta = await enviar('post', atribuicoes(await f.membership(tenant)), token, corpo);

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: codigo });
    });

    it('recusa perfil desativado com 422', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, ADMIN);
      const perfil = await perfilNoBanco(tenant, ['order.read']);
      await db.owner.query('UPDATE access_profiles SET is_active = false WHERE id = $1', [perfil]);

      const resposta = await enviar('post', atribuicoes(await f.membership(tenant)), token, {
        profileId: perfil,
        scopeType: 'TENANT',
      });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'PROFILE_INACTIVE' });
    });

    it('vínculo de outro tenant responde 404', async () => {
      const { token } = await sessao(await f.tenant(), ADMIN);
      const vinculo = await f.membership(await f.tenant());

      const resposta = await enviar('get', atribuicoes(vinculo), token);

      expect(resposta.status).toBe(404);
      expect(resposta.body).toMatchObject({ code: 'MEMBERSHIP_NOT_FOUND' });
    });

    it('exige user.manage', async () => {
      const tenant = await f.tenant();
      const { token } = await sessao(tenant, ['profile.manage', 'order.read']);

      const resposta = await enviar('get', atribuicoes(await f.membership(tenant)), token);

      expect(resposta.status).toBe(403);
    });
  });
});
