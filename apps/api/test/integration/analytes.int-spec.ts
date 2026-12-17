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

interface Analito {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly resultType: string;
  readonly formula: string | null;
}

interface Pagina {
  readonly items: readonly Analito[];
  readonly nextCursor: string | null;
}

describe('cadastro de analitos', () => {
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
      .post('/analytes')
      .set('Authorization', `Bearer ${t ?? (await gerente(tenant))}`)
      .send(corpo);

  const listar = async (tenant: string, query = '', t?: string) =>
    http()
      .get(`/analytes${query}`)
      .set('Authorization', `Bearer ${t ?? (await token(tenant))}`);

  const atualizar = async (tenant: string, id: string, corpo: Record<string, unknown>) =>
    http()
      .patch(`/analytes/${id}`)
      .set('Authorization', `Bearer ${await gerente(tenant)}`)
      .send(corpo);

  const numerico = (code: string) => ({ code, name: `Analito ${code}`, resultType: 'NUMERIC' });
  const calculado = (code: string, formula: string) => ({
    code,
    name: `Analito ${code}`,
    resultType: 'CALCULATED',
    formula,
  });

  const criado = async (tenant: string, corpo: Record<string, unknown>) =>
    (await criar(tenant, corpo)).body as Analito;

  /** Exame com os analitos dados, na ordem. */
  async function exame(tenant: string, analitos: readonly Analito[]): Promise<string> {
    const examId = await f.exam(tenant);
    for (const [ordem, analito] of analitos.entries()) {
      await db.owner.query(
        `INSERT INTO exam_analytes (tenant_id, exam_id, analyte_id, display_order)
         VALUES ($1, $2, $3, $4)`,
        [tenant, examId, analito.id, ordem + 1],
      );
    }
    return examId;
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

  describe('[RN-CAT-03] formato do código do analito', () => {
    it('código é salvo em maiúsculas', async () => {
      const resposta = await criar(await f.tenant(), numerico('rel_ag'));

      expect(resposta.status).toBe(201);
      expect((resposta.body as Analito).code).toBe('REL_AG');
    });

    it.each(['A/G', 'Na+', '4T', ''])('recusa o código %j com 400', async (code) => {
      expect((await criar(await f.tenant(), numerico(code))).status).toBe(400);
    });

    it('código é único no tenant depois de normalizado', async () => {
      const tenant = await f.tenant();
      await criar(tenant, numerico('HB'));

      const repetido = await criar(tenant, numerico(' hb '));

      expect(repetido.status).toBe(409);
      expect(repetido.body).toMatchObject({ code: 'ANALYTE_CODE_TAKEN' });
    });

    it('o mesmo código pode existir em outro tenant', async () => {
      await criar(await f.tenant(), numerico('HB'));

      expect((await criar(await f.tenant(), numerico('HB'))).status).toBe(201);
    });
  });

  it('devolve o analito numérico com os padrões preenchidos', async () => {
    const resposta = await criar(await f.tenant(), {
      code: 'GLI',
      name: ' Glicose ',
      resultType: 'NUMERIC',
      unit: 'mg/dL',
    });

    expect(resposta.body).toEqual({
      id: expect.any(String) as string,
      code: 'GLI',
      name: 'Glicose',
      unit: 'mg/dL',
      resultType: 'NUMERIC',
      decimals: 2,
      methodology: null,
      qualitativeOptions: null,
      formula: null,
      isNotifiable: false,
      isActive: true,
    });
  });

  it('cadastra analito qualitativo com as opções e a marca de normal', async () => {
    const opcoes = [
      { label: 'Negativo', isNormal: true },
      { label: 'Positivo', isNormal: false },
    ];

    const resposta = await criar(await f.tenant(), {
      code: 'SANGUE_OCULTO',
      name: 'Sangue oculto',
      resultType: 'QUALITATIVE',
      qualitativeOptions: opcoes,
    });

    expect(resposta.status).toBe(201);
    expect(resposta.body).toMatchObject({ qualitativeOptions: opcoes, unit: null });
  });

  it('qualitativo sem opções dá 400', async () => {
    const resposta = await criar(await f.tenant(), {
      code: 'COR',
      name: 'Cor',
      resultType: 'QUALITATIVE',
      qualitativeOptions: [],
    });

    expect(resposta.status).toBe(400);
  });

  it('membro de clínica sem nenhuma permissão consegue listar', async () => {
    const tenant = await f.tenant();
    await criar(tenant, numerico('HB'));

    const resposta = await listar(tenant, '', await token(tenant, [], 'CLINIC'));

    expect(resposta.status).toBe(200);
    expect((resposta.body as Pagina).items.map((a) => a.code)).toEqual(['HB']);
  });

  it('cadastrar exige catalog.manage', async () => {
    const tenant = await f.tenant();

    const resposta = await criar(tenant, numerico('HB'), await token(tenant, ['order.read']));

    expect(resposta.status).toBe(403);
  });

  describe('fórmula no cadastro', () => {
    it('aceita fórmula válida e devolve como foi escrita', async () => {
      const resposta = await criar(await f.tenant(), calculado('VCM', '{HT} / {HEM} * 10'));

      expect(resposta.status).toBe(201);
      expect((resposta.body as Analito).formula).toBe('{HT} / {HEM} * 10');
    });

    it('fórmula com erro de sintaxe dá 422 FORMULA_SYNTAX', async () => {
      const resposta = await criar(await f.tenant(), calculado('VCM', '{HT} / '));

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'FORMULA_SYNTAX' });
    });

    it('fórmula que referencia o próprio analito dá 422 FORMULA_CYCLE', async () => {
      const resposta = await criar(await f.tenant(), calculado('GLOB', '{GLOB} - 1'));

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'FORMULA_CYCLE' });
    });

    it('calculado sem fórmula dá 400', async () => {
      const resposta = await criar(await f.tenant(), {
        code: 'VCM',
        name: 'VCM',
        resultType: 'CALCULATED',
      });

      expect(resposta.status).toBe(400);
    });
  });

  describe('atualização', () => {
    it('altera os campos editáveis e desativa sem apagar', async () => {
      const tenant = await f.tenant();
      const { id } = await criado(tenant, numerico('HB'));

      const resposta = await atualizar(tenant, id, {
        name: 'Hemoglobina',
        unit: 'g/dL',
        decimals: 1,
        methodology: 'Cianometa-hemoglobina',
        isNotifiable: true,
        isActive: false,
      });

      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({
        code: 'HB',
        name: 'Hemoglobina',
        unit: 'g/dL',
        decimals: 1,
        methodology: 'Cianometa-hemoglobina',
        isNotifiable: true,
        isActive: false,
      });
    });

    it.each([
      ['código', { code: 'HB2' }],
      ['tipo de resultado', { resultType: 'TEXT' }],
    ])('%s não pode ser alterado (400)', async (_campo, corpo) => {
      const tenant = await f.tenant();
      const { id } = await criado(tenant, numerico('HB'));

      expect((await atualizar(tenant, id, corpo)).status).toBe(400);
    });

    it.each([
      ['fórmula em analito numérico', numerico('HB'), { formula: '{X} + 1' }],
      [
        'opções em analito numérico',
        numerico('HB'),
        { qualitativeOptions: [{ label: 'Negativo', isNormal: true }] },
      ],
      [
        'unidade em analito de texto',
        { code: 'OBS', name: 'Observação', resultType: 'TEXT' },
        { unit: 'mg' },
      ],
    ])('%s dá 422 ANALYTE_FIELD_NOT_APPLICABLE', async (_caso, inicial, corpo) => {
      const tenant = await f.tenant();
      const { id } = await criado(tenant, inicial);

      const resposta = await atualizar(tenant, id, corpo);

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'ANALYTE_FIELD_NOT_APPLICABLE' });
    });

    it('grava auditoria com os valores antigos e novos', async () => {
      const tenant = await f.tenant();
      const { id } = await criado(tenant, numerico('HB'));

      await atualizar(tenant, id, { decimals: 1 });

      const { rows } = await db.owner.query<{ old_data: unknown; new_data: unknown }>(
        "SELECT old_data, new_data FROM audit_logs WHERE entity_id = $1 AND action = 'UPDATE'",
        [id],
      );
      expect(rows).toEqual([{ old_data: { decimals: 2 }, new_data: { decimals: 1 } }]);
    });

    it('analito de outro tenant responde 404', async () => {
      const { id } = await criado(await f.tenant(), numerico('HB'));

      expect((await atualizar(await f.tenant(), id, { isActive: false })).status).toBe(404);
    });

    it('id malformado responde 404', async () => {
      expect((await atualizar(await f.tenant(), 'x', { isActive: false })).status).toBe(404);
    });
  });

  describe('[RN-FORM-03] fórmula alterada é revalidada nos exames que usam o analito', () => {
    it('recusa referência a analito que não está no exame', async () => {
      const tenant = await f.tenant();
      const ht = await criado(tenant, numerico('HT'));
      const hem = await criado(tenant, numerico('HEM'));
      await criado(tenant, numerico('HB'));
      const vcm = await criado(tenant, calculado('VCM', '{HT} / {HEM} * 10'));
      await exame(tenant, [ht, hem, vcm]);

      const resposta = await atualizar(tenant, vcm.id, { formula: '{HT} / {HB}' });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'FORMULA_UNKNOWN_REF' });
    });

    it('recusa ciclo entre analitos do exame', async () => {
      const tenant = await f.tenant();
      const a = await criado(tenant, calculado('A', '{B} + 1'));
      const b = await criado(tenant, numerico('B'));
      const c = await criado(tenant, calculado('C', '{A} * 2'));
      await exame(tenant, [a, b, c]);

      const resposta = await atualizar(tenant, a.id, { formula: '{C} + 1' });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'FORMULA_CYCLE' });
    });

    it('aceita fórmula cujos insumos estão em todos os exames do analito', async () => {
      const tenant = await f.tenant();
      const ht = await criado(tenant, numerico('HT'));
      const hem = await criado(tenant, numerico('HEM'));
      const vcm = await criado(tenant, calculado('VCM', '{HT} / {HEM} * 10'));
      await exame(tenant, [ht, hem, vcm]);

      const resposta = await atualizar(tenant, vcm.id, { formula: '({HT} * 10) / {HEM}' });

      expect(resposta.status).toBe(200);
      expect((resposta.body as Analito).formula).toBe('({HT} * 10) / {HEM}');
    });

    it('auto-referência é recusada mesmo sem o analito estar em exame', async () => {
      const tenant = await f.tenant();
      const vcm = await criado(tenant, calculado('VCM', '{HT} / {HEM}'));

      const resposta = await atualizar(tenant, vcm.id, { formula: '{VCM} + 1' });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'FORMULA_CYCLE' });
    });
  });

  it('lista em páginas por cursor', async () => {
    const tenant = await f.tenant();
    for (const code of ['HB', 'HT', 'HEM']) {
      await criar(tenant, numerico(code));
    }

    const primeira = (await listar(tenant, '?limit=2')).body as Pagina;
    const segunda = (await listar(tenant, `?limit=2&cursor=${String(primeira.nextCursor)}`))
      .body as Pagina;

    expect(segunda.nextCursor).toBeNull();
    expect([...primeira.items, ...segunda.items].map((a) => a.code).sort()).toEqual([
      'HB',
      'HEM',
      'HT',
    ]);
  });
});
