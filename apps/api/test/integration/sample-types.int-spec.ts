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

interface TipoDeAmostra {
  readonly id: string;
  readonly name: string;
  readonly container: string | null;
  readonly instructions: string | null;
  readonly isActive: boolean;
}

interface Pagina {
  readonly items: readonly TipoDeAmostra[];
  readonly nextCursor: string | null;
}

describe('cadastro de tipos de amostra', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;

  const http = () => request(app.getHttpServer());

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
      .post('/sample-types')
      .set('Authorization', `Bearer ${t ?? (await gerente(tenant))}`)
      .send(corpo);

  const listar = async (tenant: string, query = '', t?: string) =>
    http()
      .get(`/sample-types${query}`)
      .set('Authorization', `Bearer ${t ?? (await token(tenant))}`);

  const atualizar = async (tenant: string, id: string, corpo: Record<string, unknown>) =>
    http()
      .patch(`/sample-types/${id}`)
      .set('Authorization', `Bearer ${await gerente(tenant)}`)
      .send(corpo);

  const nomes = (pagina: Pagina) => pagina.items.map((t) => t.name);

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

  it('tipo cadastrado no tenant A aparece na lista de A e não na de B', async () => {
    const [tenantA, tenantB] = [await f.tenant(), await f.tenant()];

    const criado = await criar(tenantA, { name: 'Sangue total' });

    expect(criado.status).toBe(201);
    expect(nomes((await listar(tenantA)).body as Pagina)).toContain('Sangue total');
    expect(nomes((await listar(tenantB)).body as Pagina)).not.toContain('Sangue total');
  });

  it('devolve o tipo criado com os campos normalizados', async () => {
    const resposta = await criar(await f.tenant(), {
      name: ' Sangue total ',
      container: 'Tubo roxo (EDTA)',
      instructions: 'Homogeneizar 8 vezes',
    });

    expect(resposta.body).toEqual({
      id: expect.any(String) as string,
      name: 'Sangue total',
      container: 'Tubo roxo (EDTA)',
      instructions: 'Homogeneizar 8 vezes',
      isActive: true,
    });
  });

  it('membro de clínica sem nenhuma permissão consegue listar', async () => {
    const tenant = await f.tenant();
    await criar(tenant, { name: 'Soro' });

    const resposta = await listar(tenant, '', await token(tenant, [], 'CLINIC'));

    expect(resposta.status).toBe(200);
    expect(nomes(resposta.body as Pagina)).toEqual(['Soro']);
  });

  it('cadastrar exige catalog.manage', async () => {
    const tenant = await f.tenant();

    const resposta = await criar(tenant, { name: 'Soro' }, await token(tenant, ['order.read']));

    expect(resposta.status).toBe(403);
  });

  it.each([
    ['sem nome', {}],
    ['nome vazio', { name: '   ' }],
    ['campo desconhecido', { name: 'Soro', tenantId: 'outro' }],
  ])('recusa corpo inválido (%s) com 400', async (_caso, corpo) => {
    expect((await criar(await f.tenant(), corpo)).status).toBe(400);
  });

  it('lista em páginas por cursor', async () => {
    const tenant = await f.tenant();
    for (const nome of ['Soro', 'Plasma', 'Urina']) {
      await criar(tenant, { name: nome });
    }

    const primeira = (await listar(tenant, '?limit=2')).body as Pagina;
    const segunda = (await listar(tenant, `?limit=2&cursor=${String(primeira.nextCursor)}`))
      .body as Pagina;

    expect(primeira.nextCursor).not.toBeNull();
    expect(segunda.nextCursor).toBeNull();
    expect([...nomes(primeira), ...nomes(segunda)].sort()).toEqual(['Plasma', 'Soro', 'Urina']);
  });

  describe('atualização', () => {
    it('altera o tubo, limpa as instruções e desativa sem apagar', async () => {
      const tenant = await f.tenant();
      const { id } = (await criar(tenant, { name: 'Soro', instructions: 'Centrifugar' }))
        .body as TipoDeAmostra;

      const resposta = await atualizar(tenant, id, {
        container: 'Tubo vermelho',
        instructions: null,
        isActive: false,
      });

      expect(resposta.status).toBe(200);
      expect(((await listar(tenant)).body as Pagina).items).toEqual([
        { id, name: 'Soro', container: 'Tubo vermelho', instructions: null, isActive: false },
      ]);
    });

    it('grava auditoria com os valores antigos e novos', async () => {
      const tenant = await f.tenant();
      const { id } = (await criar(tenant, { name: 'Soro' })).body as TipoDeAmostra;

      await atualizar(tenant, id, { name: 'Soro hemolisado' });

      const { rows } = await db.owner.query<{ old_data: unknown; new_data: unknown }>(
        "SELECT old_data, new_data FROM audit_logs WHERE entity_id = $1 AND action = 'UPDATE'",
        [id],
      );
      expect(rows).toEqual([{ old_data: { name: 'Soro' }, new_data: { name: 'Soro hemolisado' } }]);
    });

    it('tipo de outro tenant responde 404', async () => {
      const { id } = (await criar(await f.tenant(), { name: 'Soro' })).body as TipoDeAmostra;

      expect((await atualizar(await f.tenant(), id, { isActive: false })).status).toBe(404);
    });

    it('id malformado responde 404', async () => {
      expect((await atualizar(await f.tenant(), 'x', { isActive: false })).status).toBe(404);
    });

    it('corpo sem nenhum campo dá 400', async () => {
      const tenant = await f.tenant();
      const { id } = (await criar(tenant, { name: 'Soro' })).body as TipoDeAmostra;

      expect((await atualizar(tenant, id, {})).status).toBe(400);
    });
  });
});
