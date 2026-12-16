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

interface ItemDoExame {
  readonly analyteId: string;
  readonly code: string;
  readonly section: string | null;
}

interface Exame {
  readonly id: string;
  readonly code: string;
  readonly analytes: readonly ItemDoExame[];
}

interface Pagina {
  readonly items: readonly Exame[];
  readonly nextCursor: string | null;
}

describe('cadastro de exames', () => {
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
      .post('/exams')
      .set('Authorization', `Bearer ${t ?? (await gerente(tenant))}`)
      .send(corpo);

  const listar = async (tenant: string, query = '', t?: string) =>
    http()
      .get(`/exams${query}`)
      .set('Authorization', `Bearer ${t ?? (await token(tenant))}`);

  const atualizar = async (tenant: string, id: string, corpo: Record<string, unknown>) =>
    http()
      .patch(`/exams/${id}`)
      .set('Authorization', `Bearer ${await gerente(tenant)}`)
      .send(corpo);

  /** Corpo mínimo válido com os analitos dados, na ordem. */
  const corpo = async (tenant: string, code: string, analitos: readonly string[]) => ({
    code,
    name: `Exame ${code}`,
    sampleTypeId: await f.sampleType(tenant),
    turnaroundHours: 24,
    analytes: analitos.map((analyteId) => ({ analyteId })),
  });

  const codigos = (exame: Exame) => exame.analytes.map((a) => a.code);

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

  describe('[RN-CAT-02] exame ↔ analitos N:N ordenados', () => {
    it('o mesmo analito entra em dois exames, cada um com a sua ordem', async () => {
      const tenant = await f.tenant();
      const hb = await f.analyte(tenant, { code: 'HB' });
      const ht = await f.analyte(tenant, { code: 'HT' });
      const gli = await f.analyte(tenant, { code: 'GLI' });

      const hemograma = await criar(tenant, await corpo(tenant, 'HEMO', [hb, ht]));
      const perfil = await criar(tenant, await corpo(tenant, 'PERFIL', [gli, ht, hb]));

      expect(hemograma.status).toBe(201);
      expect(perfil.status).toBe(201);
      expect(codigos(hemograma.body as Exame)).toEqual(['HB', 'HT']);
      expect(codigos(perfil.body as Exame)).toEqual(['GLI', 'HT', 'HB']);
    });

    it('a lista devolve os analitos na ordem de exibição', async () => {
      const tenant = await f.tenant();
      const a = await f.analyte(tenant, { code: 'ZZ' });
      const b = await f.analyte(tenant, { code: 'AA' });
      await criar(tenant, await corpo(tenant, 'X', [a, b]));

      const { items } = (await listar(tenant)).body as Pagina;

      expect(items.map(codigos)).toEqual([['ZZ', 'AA']]);
    });

    it('trocar a composição substitui os analitos e a ordem', async () => {
      const tenant = await f.tenant();
      const hb = await f.analyte(tenant, { code: 'HB' });
      const ht = await f.analyte(tenant, { code: 'HT' });
      const gli = await f.analyte(tenant, { code: 'GLI' });
      const { id } = (await criar(tenant, await corpo(tenant, 'HEMO', [hb, ht]))).body as Exame;

      const resposta = await atualizar(tenant, id, {
        analytes: [
          { analyteId: gli, section: 'Bioquímica' },
          { analyteId: hb, section: 'Eritrograma' },
        ],
      });

      expect(resposta.status).toBe(200);
      expect((resposta.body as Exame).analytes).toEqual([
        { analyteId: gli, code: 'GLI', name: expect.any(String) as string, section: 'Bioquímica' },
        { analyteId: hb, code: 'HB', name: expect.any(String) as string, section: 'Eritrograma' },
      ]);
    });

    it('analito repetido no mesmo exame dá 400', async () => {
      const tenant = await f.tenant();
      const hb = await f.analyte(tenant);

      expect((await criar(tenant, await corpo(tenant, 'X', [hb, hb]))).status).toBe(400);
    });

    it('exame sem analitos dá 400', async () => {
      const tenant = await f.tenant();

      expect((await criar(tenant, await corpo(tenant, 'X', []))).status).toBe(400);
    });
  });

  describe('[RN-FORM-03] fórmulas validadas na composição do exame', () => {
    it('aceita calculado cujos insumos estão no exame', async () => {
      const tenant = await f.tenant();
      const ht = await f.analyte(tenant, { code: 'HT' });
      const hem = await f.analyte(tenant, { code: 'HEM' });
      const vcm = await f.analyte(tenant, {
        code: 'VCM',
        result_type: 'CALCULATED',
        formula: '{HT} / {HEM} * 10',
      });

      expect((await criar(tenant, await corpo(tenant, 'HEMO', [ht, hem, vcm]))).status).toBe(201);
    });

    it('recusa calculado sem um dos insumos no exame', async () => {
      const tenant = await f.tenant();
      const ht = await f.analyte(tenant, { code: 'HT' });
      const vcm = await f.analyte(tenant, {
        code: 'VCM',
        result_type: 'CALCULATED',
        formula: '{HT} / {HEM} * 10',
      });

      const resposta = await criar(tenant, await corpo(tenant, 'HEMO', [ht, vcm]));

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'FORMULA_UNKNOWN_REF' });
    });

    it('recusa composição que forma ciclo entre calculados', async () => {
      const tenant = await f.tenant();
      const a = await f.analyte(tenant, { code: 'A', result_type: 'CALCULATED', formula: '{B}' });
      const b = await f.analyte(tenant, { code: 'B', result_type: 'CALCULATED', formula: '{A}' });

      const resposta = await criar(tenant, await corpo(tenant, 'X', [a, b]));

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'FORMULA_CYCLE' });
    });

    it('recusa troca de composição que remove um insumo', async () => {
      const tenant = await f.tenant();
      const ht = await f.analyte(tenant, { code: 'HT' });
      const hem = await f.analyte(tenant, { code: 'HEM' });
      const vcm = await f.analyte(tenant, {
        code: 'VCM',
        result_type: 'CALCULATED',
        formula: '{HT} / {HEM}',
      });
      const { id } = (await criar(tenant, await corpo(tenant, 'HEMO', [ht, hem, vcm])))
        .body as Exame;

      const resposta = await atualizar(tenant, id, {
        analytes: [{ analyteId: ht }, { analyteId: vcm }],
      });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'FORMULA_UNKNOWN_REF' });
    });
  });

  describe('isolamento e referências', () => {
    it('exame do tenant A não aparece na lista de B', async () => {
      const tenantA = await f.tenant();
      await criar(tenantA, await corpo(tenantA, 'HEMO', [await f.analyte(tenantA)]));

      const { items } = (await listar(await f.tenant())).body as Pagina;

      expect(items).toEqual([]);
    });

    it('analito de outro tenant dá 422 EXAM_ANALYTE_UNKNOWN', async () => {
      const tenant = await f.tenant();
      const alheio = await f.analyte(await f.tenant());

      const resposta = await criar(tenant, await corpo(tenant, 'X', [alheio]));

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'EXAM_ANALYTE_UNKNOWN' });
    });

    it('tipo de amostra de outro tenant dá 422 EXAM_SAMPLE_TYPE_UNKNOWN', async () => {
      const tenant = await f.tenant();
      const base = await corpo(tenant, 'X', [await f.analyte(tenant)]);

      const resposta = await criar(tenant, {
        ...base,
        sampleTypeId: await f.sampleType(await f.tenant()),
      });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'EXAM_SAMPLE_TYPE_UNKNOWN' });
    });

    it('código é único no tenant depois de normalizado', async () => {
      const tenant = await f.tenant();
      const hb = await f.analyte(tenant);
      await criar(tenant, await corpo(tenant, 'HEMO', [hb]));

      const repetido = await criar(tenant, await corpo(tenant, ' hemo ', [hb]));

      expect(repetido.status).toBe(409);
      expect(repetido.body).toMatchObject({ code: 'EXAM_CODE_TAKEN' });
    });
  });

  it('devolve o exame criado com os padrões preenchidos', async () => {
    const tenant = await f.tenant();
    const hb = await f.analyte(tenant, { code: 'HB', name: 'Hemoglobina' });
    const base = await corpo(tenant, 'hemo', [hb]);

    const resposta = await criar(tenant, { ...base, name: ' Hemograma ' });

    expect(resposta.body).toEqual({
      id: expect.any(String) as string,
      code: 'HEMO',
      name: 'Hemograma',
      sampleTypeId: base.sampleTypeId,
      turnaroundHours: 24,
      urgentFactor: '1',
      isNotifiable: false,
      isActive: true,
      analytes: [{ analyteId: hb, code: 'HB', name: 'Hemoglobina', section: null }],
    });
  });

  it('membro de clínica sem permissão consegue listar e cadastrar exige catalog.manage', async () => {
    const tenant = await f.tenant();
    const base = await corpo(tenant, 'HEMO', [await f.analyte(tenant)]);

    expect((await criar(tenant, base, await token(tenant, ['order.read']))).status).toBe(403);
    expect((await listar(tenant, '', await token(tenant, [], 'CLINIC'))).status).toBe(200);
  });

  describe('atualização', () => {
    it('altera prazo, fator de urgência e desativa, com auditoria', async () => {
      const tenant = await f.tenant();
      const { id } = (await criar(tenant, await corpo(tenant, 'HEMO', [await f.analyte(tenant)])))
        .body as Exame;

      const resposta = await atualizar(tenant, id, {
        turnaroundHours: 4,
        urgentFactor: '1.5',
        isActive: false,
      });

      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({
        turnaroundHours: 4,
        urgentFactor: '1.5',
        isActive: false,
      });
      const { rows } = await db.owner.query<{ old_data: unknown; new_data: unknown }>(
        "SELECT old_data, new_data FROM audit_logs WHERE entity_id = $1 AND action = 'UPDATE'",
        [id],
      );
      expect(rows).toEqual([
        {
          old_data: { turnaroundHours: 24, urgentFactor: '1', isActive: true },
          new_data: { turnaroundHours: 4, urgentFactor: '1.5', isActive: false },
        },
      ]);
    });

    it('corrige o código, normalizado para maiúsculas', async () => {
      const tenant = await f.tenant();
      const { id } = (await criar(tenant, await corpo(tenant, 'HEMOO', [await f.analyte(tenant)])))
        .body as Exame;

      const resposta = await atualizar(tenant, id, { code: ' hemo ' });

      expect(resposta.status).toBe(200);
      expect((resposta.body as Exame).code).toBe('HEMO');
    });

    it('trocar para um código já usado no tenant dá 409', async () => {
      const tenant = await f.tenant();
      const hb = await f.analyte(tenant);
      await criar(tenant, await corpo(tenant, 'HEMO', [hb]));
      const { id } = (await criar(tenant, await corpo(tenant, 'PERFIL', [hb]))).body as Exame;

      const resposta = await atualizar(tenant, id, { code: 'hemo' });

      expect(resposta.status).toBe(409);
      expect(resposta.body).toMatchObject({ code: 'EXAM_CODE_TAKEN' });
    });

    it('exame de outro tenant responde 404', async () => {
      const tenantA = await f.tenant();
      const { id } = (await criar(tenantA, await corpo(tenantA, 'X', [await f.analyte(tenantA)])))
        .body as Exame;

      expect((await atualizar(await f.tenant(), id, { isActive: false })).status).toBe(404);
    });

    it('id malformado responde 404', async () => {
      expect((await atualizar(await f.tenant(), 'x', { isActive: false })).status).toBe(404);
    });
  });

  it('lista em páginas por cursor', async () => {
    const tenant = await f.tenant();
    const hb = await f.analyte(tenant);
    for (const code of ['A', 'B', 'C']) {
      await criar(tenant, await corpo(tenant, code, [hb]));
    }

    const primeira = (await listar(tenant, '?limit=2')).body as Pagina;
    const segunda = (await listar(tenant, `?limit=2&cursor=${String(primeira.nextCursor)}`))
      .body as Pagina;

    expect(segunda.nextCursor).toBeNull();
    expect([...primeira.items, ...segunda.items].map((e) => e.code).sort()).toEqual([
      'A',
      'B',
      'C',
    ]);
  });
});
