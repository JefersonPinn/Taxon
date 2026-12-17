import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { LabUnitView, PermissionCode } from '@taxon/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

interface Pagina {
  readonly items: readonly LabUnitView[];
  readonly nextCursor: string | null;
}

const ENDERECO = {
  cep: '01310-100',
  street: 'Avenida Paulista',
  number: '1000',
  district: 'Bela Vista',
  city: 'São Paulo',
  uf: 'SP',
};

describe('cadastro de unidades do laboratório', () => {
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

  const gerente = (tenant: string) => token(tenant, ['lab_unit.manage']);

  const criar = async (tenant: string, corpo: Record<string, unknown>, t?: string) =>
    http()
      .post('/lab-units')
      .set('Authorization', `Bearer ${t ?? (await gerente(tenant))}`)
      .send(corpo);

  const listar = async (tenant: string, query = '', t?: string) =>
    http()
      .get(`/lab-units${query}`)
      .set('Authorization', `Bearer ${t ?? (await gerente(tenant))}`);

  const atualizar = async (tenant: string, id: string, corpo: Record<string, unknown>) =>
    http()
      .patch(`/lab-units/${id}`)
      .set('Authorization', `Bearer ${await gerente(tenant)}`)
      .send(corpo);

  const codigos = (pagina: Pagina) => pagina.items.map((u) => u.code);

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

  it('devolve a unidade criada com os campos normalizados', async () => {
    const resposta = await criar(await f.tenant(), {
      code: ' cen ',
      name: ' Central ',
      cnpj: '11.222.333/0001-81',
      crmvRegistration: 'CRMV-SP 1234',
      address: { ...ENDERECO, complement: 'Sala 2' },
      phone: '(11) 3333-4444',
    });

    expect(resposta.status).toBe(201);
    expect(resposta.body).toEqual({
      id: expect.any(String) as string,
      code: 'CEN',
      name: 'Central',
      cnpj: '11222333000181',
      crmvRegistration: 'CRMV-SP 1234',
      address: { ...ENDERECO, cep: '01310100', complement: 'Sala 2' },
      phone: '1133334444',
      isActive: true,
    });
  });

  it('opcionais ausentes ficam nulos, inclusive o endereço', async () => {
    const resposta = await criar(await f.tenant(), { code: 'CEN', name: 'Central' });

    expect(resposta.body).toMatchObject({
      cnpj: null,
      crmvRegistration: null,
      address: null,
      phone: null,
    });
  });

  it('código é único no tenant, sem diferenciar maiúsculas', async () => {
    const tenant = await f.tenant();
    await criar(tenant, { code: 'CEN', name: 'Central' });

    const repetida = await criar(tenant, { code: 'cen', name: 'Outra' });

    expect(repetida.status).toBe(409);
    expect(repetida.body).toMatchObject({ code: 'LAB_UNIT_CODE_TAKEN' });
  });

  it('o mesmo código pode existir em outro tenant', async () => {
    await criar(await f.tenant(), { code: 'CEN', name: 'Central' });

    expect((await criar(await f.tenant(), { code: 'CEN', name: 'Central' })).status).toBe(201);
  });

  it('lista só as unidades do próprio tenant, em páginas por cursor', async () => {
    const [tenant, outro] = [await f.tenant(), await f.tenant()];
    for (const code of ['A', 'B', 'C']) {
      await criar(tenant, { code, name: `Unidade ${code}` });
    }
    await criar(outro, { code: 'X', name: 'De outro' });

    const primeira = (await listar(tenant, '?limit=2')).body as Pagina;
    const segunda = (await listar(tenant, `?limit=2&cursor=${String(primeira.nextCursor)}`))
      .body as Pagina;

    expect(primeira.items).toHaveLength(2);
    expect(segunda.nextCursor).toBeNull();
    expect([...codigos(primeira), ...codigos(segunda)].sort()).toEqual(['A', 'B', 'C']);
  });

  it.each([
    ['listar', (tenant: string, t: string) => listar(tenant, '', t)],
    ['cadastrar', (tenant: string, t: string) => criar(tenant, { code: 'X', name: 'X' }, t)],
  ])('%s exige lab_unit.manage', async (_acao, chamar) => {
    const tenant = await f.tenant();

    expect((await chamar(tenant, await token(tenant, ['catalog.manage']))).status).toBe(403);
  });

  it.each([
    ['sem código', { name: 'Central' }],
    ['CNPJ inválido', { code: 'CEN', name: 'Central', cnpj: '11222333000182' }],
    ['campo desconhecido', { code: 'CEN', name: 'Central', tenantId: 'outro' }],
  ])('recusa corpo inválido (%s) com 400', async (_caso, corpo) => {
    expect((await criar(await f.tenant(), corpo)).status).toBe(400);
  });

  describe('atualização', () => {
    it('altera dados, limpa o endereço e desativa sem apagar', async () => {
      const tenant = await f.tenant();
      const { id } = (await criar(tenant, { code: 'CEN', name: 'Central', address: ENDERECO }))
        .body as LabUnitView;

      const resposta = await atualizar(tenant, id, {
        name: 'Unidade Central',
        address: null,
        isActive: false,
      });

      expect(resposta.status).toBe(200);
      expect(((await listar(tenant)).body as Pagina).items).toEqual([
        {
          id,
          code: 'CEN',
          name: 'Unidade Central',
          cnpj: null,
          crmvRegistration: null,
          address: null,
          phone: null,
          isActive: false,
        },
      ]);
    });

    it('código não pode ser alterado: compõe o código das amostras', async () => {
      const tenant = await f.tenant();
      const { id } = (await criar(tenant, { code: 'CEN', name: 'Central' })).body as LabUnitView;

      expect((await atualizar(tenant, id, { code: 'OUTRO' })).status).toBe(400);
    });

    it('grava auditoria só com os campos enviados', async () => {
      const tenant = await f.tenant();
      const { id } = (await criar(tenant, { code: 'CEN', name: 'Central' })).body as LabUnitView;

      await atualizar(tenant, id, { phone: '11 3333-4444' });

      const { rows } = await db.owner.query<{ old_data: unknown; new_data: unknown }>(
        "SELECT old_data, new_data FROM audit_logs WHERE entity_id = $1 AND action = 'UPDATE'",
        [id],
      );
      expect(rows).toEqual([{ old_data: { phone: null }, new_data: { phone: '1133334444' } }]);
    });

    it('unidade de outro tenant responde 404', async () => {
      const { id } = (await criar(await f.tenant(), { code: 'CEN', name: 'Central' }))
        .body as LabUnitView;

      expect((await atualizar(await f.tenant(), id, { isActive: false })).status).toBe(404);
    });

    it('id malformado responde 404', async () => {
      expect((await atualizar(await f.tenant(), 'nao-e-uuid', { isActive: false })).status).toBe(
        404,
      );
    });
  });
});
