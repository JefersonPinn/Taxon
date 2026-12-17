import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { PermissionCode } from '@taxon/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

interface Especie {
  readonly id: string;
  readonly commonName: string;
  readonly scientificName: string | null;
  readonly isActive: boolean;
}

interface Pagina {
  readonly items: readonly Especie[];
  readonly nextCursor: string | null;
}

describe('cadastro de espécies', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;

  const http = () => request(app.getHttpServer());

  /** Vínculo com perfil de escopo TENANT contendo as permissões dadas (nenhuma por padrão). */
  async function token(
    tenant: string,
    permissoes: readonly PermissionCode[] = [],
    tipo: 'LAB' | 'CLINIC' = 'LAB',
  ): Promise<string> {
    const membershipId = await f.membership(tenant, tipo);
    const { rows } = await db.owner.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [membershipId],
    );
    if (permissoes.length > 0) {
      const perfil = await f.accessProfile(tenant, tipo);
      for (const code of permissoes) {
        await f.grantPermission(tenant, perfil, code);
      }
      await f.assignProfile(tenant, membershipId, perfil, { scope_type: 'TENANT' });
    }
    return await app
      .get(AccessTokenService)
      .issue({ userId: rows[0]?.user_id ?? '', tenantId: tenant, membershipId });
  }

  const gerente = (tenant: string) => token(tenant, ['catalog.manage']);

  const criar = async (tenant: string, corpo: Record<string, unknown>, t?: string) =>
    http()
      .post('/species')
      .set('Authorization', `Bearer ${t ?? (await gerente(tenant))}`)
      .send(corpo);

  const listar = async (tenant: string, query = '', t?: string) =>
    http()
      .get(`/species${query}`)
      .set('Authorization', `Bearer ${t ?? (await token(tenant))}`);

  const nomes = (pagina: Pagina) => pagina.items.map((e) => e.commonName);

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

  describe('[RN-CAT-01] espécie dinâmica por tenant', () => {
    it('espécie cadastrada no tenant A aparece na lista de A e não na de B', async () => {
      const [tenantA, tenantB] = [await f.tenant(), await f.tenant()];

      const criada = await criar(tenantA, { commonName: 'Grilo' });

      expect(criada.status).toBe(201);
      expect(nomes((await listar(tenantA)).body as Pagina)).toContain('Grilo');
      expect(nomes((await listar(tenantB)).body as Pagina)).not.toContain('Grilo');
    });

    it('nome é único no tenant sem diferenciar maiúsculas', async () => {
      const tenant = await f.tenant();
      await criar(tenant, { commonName: 'Grilo' });

      const repetida = await criar(tenant, { commonName: '  grILO ' });

      expect(repetida.status).toBe(409);
      expect(repetida.body).toMatchObject({ code: 'SPECIES_NAME_TAKEN' });
    });

    it('o mesmo nome pode existir em outro tenant', async () => {
      await criar(await f.tenant(), { commonName: 'Grilo' });

      expect((await criar(await f.tenant(), { commonName: 'Grilo' })).status).toBe(201);
    });
  });

  it('devolve a espécie criada com os campos normalizados', async () => {
    const resposta = await criar(await f.tenant(), {
      commonName: '  Cão ',
      scientificName: 'Canis lupus familiaris',
    });

    expect(resposta.body).toEqual({
      id: expect.any(String) as string,
      commonName: 'Cão',
      scientificName: 'Canis lupus familiaris',
      isActive: true,
    });
  });

  it('membro de clínica sem nenhuma permissão consegue listar o catálogo', async () => {
    const tenant = await f.tenant();
    await criar(tenant, { commonName: 'Gato' });

    const resposta = await listar(tenant, '', await token(tenant, [], 'CLINIC'));

    expect(resposta.status).toBe(200);
    expect(nomes(resposta.body as Pagina)).toEqual(['Gato']);
  });

  it('cadastrar exige catalog.manage', async () => {
    const tenant = await f.tenant();

    const resposta = await criar(
      tenant,
      { commonName: 'Gato' },
      await token(tenant, ['order.read']),
    );

    expect(resposta.status).toBe(403);
  });

  it.each([
    ['sem nome', {}],
    ['nome vazio', { commonName: '   ' }],
    ['campo desconhecido', { commonName: 'Gato', tenantId: 'outro' }],
  ])('recusa corpo inválido (%s) com 400', async (_caso, corpo) => {
    expect((await criar(await f.tenant(), corpo)).status).toBe(400);
  });

  it('lista em páginas por cursor', async () => {
    const tenant = await f.tenant();
    for (const nome of ['Cão', 'Gato', 'Equino']) {
      await criar(tenant, { commonName: nome });
    }

    const primeira = (await listar(tenant, '?limit=2')).body as Pagina;
    const segunda = (await listar(tenant, `?limit=2&cursor=${String(primeira.nextCursor)}`))
      .body as Pagina;

    expect(primeira.items).toHaveLength(2);
    expect(primeira.nextCursor).not.toBeNull();
    expect(segunda.items).toHaveLength(1);
    expect(segunda.nextCursor).toBeNull();
    expect([...nomes(primeira), ...nomes(segunda)].sort()).toEqual(['Cão', 'Equino', 'Gato']);
  });

  describe('atualização', () => {
    const atualizar = async (tenant: string, id: string, corpo: Record<string, unknown>) =>
      http()
        .patch(`/species/${id}`)
        .set('Authorization', `Bearer ${await gerente(tenant)}`)
        .send(corpo);

    it('renomeia e desativa sem apagar', async () => {
      const tenant = await f.tenant();
      const { id } = (await criar(tenant, { commonName: 'Grilo' })).body as Especie;

      const resposta = await atualizar(tenant, id, {
        commonName: 'Grilo-doméstico',
        isActive: false,
      });

      expect(resposta.status).toBe(200);
      expect(((await listar(tenant)).body as Pagina).items).toEqual([
        { id, commonName: 'Grilo-doméstico', scientificName: null, isActive: false },
      ]);
    });

    it('grava auditoria com os valores antigos e novos', async () => {
      const tenant = await f.tenant();
      const { id } = (await criar(tenant, { commonName: 'Grilo' })).body as Especie;

      await atualizar(tenant, id, { isActive: false });

      const { rows } = await db.owner.query<{ old_data: unknown; new_data: unknown }>(
        "SELECT old_data, new_data FROM audit_logs WHERE entity_id = $1 AND action = 'UPDATE'",
        [id],
      );
      expect(rows).toEqual([{ old_data: { isActive: true }, new_data: { isActive: false } }]);
    });

    it('renomear para um nome já usado no tenant dá 409', async () => {
      const tenant = await f.tenant();
      await criar(tenant, { commonName: 'Cão' });
      const { id } = (await criar(tenant, { commonName: 'Gato' })).body as Especie;

      const resposta = await atualizar(tenant, id, { commonName: 'CÃO' });

      expect(resposta.status).toBe(409);
      expect(resposta.body).toMatchObject({ code: 'SPECIES_NAME_TAKEN' });
    });

    it('espécie de outro tenant responde 404', async () => {
      const { id } = (await criar(await f.tenant(), { commonName: 'Grilo' })).body as Especie;

      const resposta = await atualizar(await f.tenant(), id, { isActive: false });

      expect(resposta.status).toBe(404);
    });

    it('id malformado responde 404, como espécie inexistente', async () => {
      const resposta = await atualizar(await f.tenant(), 'nao-e-um-uuid', { isActive: false });

      expect(resposta.status).toBe(404);
    });

    it('corpo sem nenhum campo dá 400', async () => {
      const tenant = await f.tenant();
      const { id } = (await criar(tenant, { commonName: 'Grilo' })).body as Especie;

      expect((await atualizar(tenant, id, {})).status).toBe(400);
    });
  });
});
