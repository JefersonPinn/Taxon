import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Page, PermissionCode, PriceItemView, PriceTableView } from '@taxon/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

describe('tabelas de preço', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;

  async function token(tenant: string, permissoes: readonly PermissionCode[]): Promise<string> {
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

  const enviar = (
    metodo: 'get' | 'post' | 'patch',
    url: string,
    bearer: string,
    corpo?: Record<string, unknown>,
  ) => {
    const req = request(app.getHttpServer())[metodo](url).set('Authorization', `Bearer ${bearer}`);
    return corpo === undefined ? req : req.send(corpo);
  };

  /** Laboratório com gerente de preços, uma tabela e um exame. */
  async function cenario() {
    const tenant = await f.tenant();
    const bearer = await token(tenant, ['price_table.manage']);
    const tabela = (await enviar('post', '/price-tables', bearer, { name: 'Balcão' }))
      .body as PriceTableView;
    return { tenant, bearer, tabela, exame: await f.exam(tenant) };
  }

  const vigentes = async (bearer: string, tabela: string, extra = '') =>
    (
      (await enviar('get', `/price-tables/${tabela}/items?${extra}`, bearer))
        .body as Page<PriceItemView>
    ).items;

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

  describe('tabelas', () => {
    it('cria, renomeia e lista as tabelas do laboratório', async () => {
      const { bearer, tabela } = await cenario();

      const renomeada = await enviar('patch', `/price-tables/${tabela.id}`, bearer, {
        name: 'Balcão 2027',
      });
      const lista = await enviar('get', '/price-tables', bearer);

      expect(tabela).toEqual({
        id: expect.any(String) as string,
        name: 'Balcão',
        isDefault: false,
      });
      expect(renomeada.body).toMatchObject({ name: 'Balcão 2027' });
      expect((lista.body as Page<PriceTableView>).items).toEqual([renomeada.body]);
    });

    it('[RN-PRICE-02] marcar outra tabela como padrão desmarca a anterior', async () => {
      const { bearer, tabela } = await cenario();
      await enviar('patch', `/price-tables/${tabela.id}`, bearer, { isDefault: true });
      const nova = (
        await enviar('post', '/price-tables', bearer, { name: 'Nova', isDefault: true })
      ).body as PriceTableView;

      const lista = (await enviar('get', '/price-tables', bearer)).body as Page<PriceTableView>;

      expect(lista.items.filter((t) => t.isDefault).map((t) => t.id)).toEqual([nova.id]);
    });

    it('tabela de outro tenant responde 404', async () => {
      const { tabela } = await cenario();
      const { bearer } = await cenario();

      const resposta = await enviar('patch', `/price-tables/${tabela.id}`, bearer, { name: 'X' });

      expect(resposta.status).toBe(404);
      expect(resposta.body).toMatchObject({ code: 'PRICE_TABLE_NOT_FOUND' });
    });

    it('exige price_table.manage', async () => {
      const tenant = await f.tenant();
      const semPermissao = await token(tenant, ['catalog.manage']);

      expect((await enviar('get', '/price-tables', semPermissao)).status).toBe(403);
    });
  });

  describe('[RN-PRICE-01] preços com vigência', () => {
    it('define o preço do exame, com início pelo relógio do banco', async () => {
      const { bearer, tabela, exame } = await cenario();

      const resposta = await enviar('post', `/price-tables/${tabela.id}/items`, bearer, {
        examId: exame,
        price: '35.9',
      });

      expect(resposta.status).toBe(201);
      expect(resposta.body).toEqual({
        id: expect.any(String) as string,
        priceTableId: tabela.id,
        examId: exame,
        price: '35.90',
        validFrom: expect.any(String) as string,
        validTo: null,
      });
    });

    it('preço novo encerra o anterior; o histórico continua consultável', async () => {
      const { bearer, tabela, exame } = await cenario();
      const url = `/price-tables/${tabela.id}/items`;
      const antigo = (await enviar('post', url, bearer, { examId: exame, price: '30' }))
        .body as PriceItemView;

      const novo = (await enviar('post', url, bearer, { examId: exame, price: '32.50' }))
        .body as PriceItemView;

      expect((await vigentes(bearer, tabela.id)).map((i) => i.price)).toEqual(['32.50']);
      const historico = await vigentes(bearer, tabela.id, 'current=false');
      expect(historico.map((i) => [i.id, i.validTo === null])).toEqual([
        [antigo.id, false],
        [novo.id, true],
      ]);
      const encerrado = historico[0];
      expect(encerrado?.validTo).toBe(novo.validFrom);
    });

    it('encerrar tira o exame da tabela sem apagar o histórico', async () => {
      const { bearer, tabela, exame } = await cenario();
      const item = (
        await enviar('post', `/price-tables/${tabela.id}/items`, bearer, {
          examId: exame,
          price: '10',
        })
      ).body as PriceItemView;

      const encerrado = await enviar(
        'post',
        `/price-tables/${tabela.id}/items/${item.id}/close`,
        bearer,
      );
      const deNovo = await enviar(
        'post',
        `/price-tables/${tabela.id}/items/${item.id}/close`,
        bearer,
      );

      expect(encerrado.status).toBe(200);
      expect((encerrado.body as PriceItemView).validTo).not.toBeNull();
      expect(deNovo.status).toBe(409);
      expect(deNovo.body).toMatchObject({ code: 'PRICE_ITEM_CLOSED' });
      expect(await vigentes(bearer, tabela.id)).toEqual([]);
      expect(await vigentes(bearer, tabela.id, 'current=false')).toHaveLength(1);
    });

    it('exame inexistente no laboratório responde 422', async () => {
      const { bearer, tabela } = await cenario();
      const alheio = await f.exam(await f.tenant());

      const resposta = await enviar('post', `/price-tables/${tabela.id}/items`, bearer, {
        examId: alheio,
        price: '10',
      });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'PRICE_EXAM_NOT_FOUND' });
    });

    it('item de outra tabela responde 404', async () => {
      const { bearer, tabela, exame } = await cenario();
      const outra = (await enviar('post', '/price-tables', bearer, { name: 'Outra' }))
        .body as PriceTableView;
      const item = (
        await enviar('post', `/price-tables/${tabela.id}/items`, bearer, {
          examId: exame,
          price: '10',
        })
      ).body as PriceItemView;

      const resposta = await enviar(
        'post',
        `/price-tables/${outra.id}/items/${item.id}/close`,
        bearer,
      );

      expect(resposta.status).toBe(404);
      expect(resposta.body).toMatchObject({ code: 'PRICE_ITEM_NOT_FOUND' });
    });
  });

  describe('tabela da clínica', () => {
    it('define e tira a tabela de preço da clínica', async () => {
      const tenant = await f.tenant();
      const bearer = await token(tenant, ['clinic.manage']);
      const clinica = await f.clinic(tenant);
      const tabela = await f.priceTable(tenant);

      const definida = await enviar('patch', `/clinics/${clinica}`, bearer, {
        priceTableId: tabela,
      });
      const tirada = await enviar('patch', `/clinics/${clinica}`, bearer, { priceTableId: null });

      expect(definida.body).toMatchObject({ priceTableId: tabela });
      expect(tirada.body).toMatchObject({ priceTableId: null });
    });

    it('tabela inexistente no laboratório responde 422', async () => {
      const tenant = await f.tenant();
      const bearer = await token(tenant, ['clinic.manage']);
      const clinica = await f.clinic(tenant);

      const resposta = await enviar('patch', `/clinics/${clinica}`, bearer, {
        priceTableId: await f.priceTable(await f.tenant()),
      });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'CLINIC_PRICE_TABLE_NOT_FOUND' });
    });
  });
});
