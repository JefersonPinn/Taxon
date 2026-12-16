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

interface Faixa {
  readonly id: string;
  readonly sex: string;
  readonly minAgeMonths: number | null;
  readonly maxAgeMonths: number | null;
  readonly optimalMin: string | null;
  readonly optimalMax: string | null;
  readonly validFrom: string;
  readonly validTo: string | null;
}

interface Pagina {
  readonly items: readonly Faixa[];
  readonly nextCursor: string | null;
}

describe('cadastro de faixas de referência', () => {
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

  const rt = (tenant: string) => token(tenant, ['reference_range.manage']);

  const criar = async (tenant: string, corpo: Record<string, unknown>, t?: string) =>
    http()
      .post('/reference-ranges')
      .set('Authorization', `Bearer ${t ?? (await rt(tenant))}`)
      .send(corpo);

  const listar = async (tenant: string, query = '', t?: string) =>
    http()
      .get(`/reference-ranges${query}`)
      .set('Authorization', `Bearer ${t ?? (await token(tenant))}`);

  /** Analito numérico e espécie do tenant, prontos para receber faixas. */
  async function alvo(tenant: string) {
    return { analyteId: await f.analyte(tenant), speciesId: await f.species(tenant) };
  }

  const faixa = (
    base: { analyteId: string; speciesId: string },
    extra: Record<string, unknown> = {},
  ) => ({ ...base, sex: 'ANY', optimalMin: '5.5', optimalMax: '8.5', ...extra });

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

  it('cria faixa vigente a partir de agora, com os limites como texto decimal', async () => {
    const tenant = await f.tenant();
    const base = await alvo(tenant);

    const resposta = await criar(
      tenant,
      faixa(base, { criticalMin: '3', criticalMax: '10.25', referenceText: ' 5,5 a 8,5 ' }),
    );

    expect(resposta.status).toBe(201);
    expect(resposta.body).toEqual({
      id: expect.any(String) as string,
      ...base,
      sex: 'ANY',
      minAgeMonths: null,
      maxAgeMonths: null,
      optimalMin: '5.5',
      optimalMax: '8.5',
      criticalMin: '3',
      criticalMax: '10.25',
      referenceText: '5,5 a 8,5',
      validFrom: expect.any(String) as string,
      validTo: null,
    });
  });

  describe('[RN-RANGE-10] nova faixa encerra a vigência anterior', () => {
    it('a faixa anterior ganha valid_to igual ao valid_from da nova e não muda mais nada', async () => {
      const tenant = await f.tenant();
      const base = await alvo(tenant);
      const antiga = (await criar(tenant, faixa(base))).body as Faixa;

      const nova = (await criar(tenant, faixa(base, { optimalMax: '9' }))).body as Faixa;

      const todas = ((await listar(tenant, `?analyteId=${base.analyteId}`)).body as Pagina).items;
      const encerrada = todas.find((r) => r.id === antiga.id);
      expect(encerrada).toEqual({ ...antiga, validTo: nova.validFrom });
      expect(todas.find((r) => r.id === nova.id)?.validTo).toBeNull();
    });

    it('encerra só as faixas do mesmo sexo que se sobrepõem na idade', async () => {
      const tenant = await f.tenant();
      const base = await alvo(tenant);
      const filhote = (await criar(tenant, faixa(base, { maxAgeMonths: 12 }))).body as Faixa;
      const adulto = (await criar(tenant, faixa(base, { minAgeMonths: 12 }))).body as Faixa;
      const femea = (await criar(tenant, faixa(base, { sex: 'F', minAgeMonths: 12 })))
        .body as Faixa;

      await criar(tenant, faixa(base, { minAgeMonths: 24, optimalMin: '6' }));

      const vigentes = ((await listar(tenant, '?current=true')).body as Pagina).items;
      const ids = vigentes.map((r) => r.id);
      expect(ids).toContain(filhote.id);
      expect(ids).toContain(femea.id);
      expect(ids).not.toContain(adulto.id);
    });

    it('não encerra faixa de outra espécie nem de outro analito', async () => {
      const tenant = await f.tenant();
      const base = await alvo(tenant);
      const outraEspecie = (
        await criar(tenant, faixa({ ...base, speciesId: await f.species(tenant) }))
      ).body as Faixa;

      await criar(tenant, faixa(base));

      const vigentes = ((await listar(tenant, '?current=true')).body as Pagina).items;
      expect(vigentes.map((r) => r.id)).toContain(outraEspecie.id);
    });

    it('grava uma auditoria com a faixa criada e as encerradas', async () => {
      const tenant = await f.tenant();
      const base = await alvo(tenant);
      const antiga = (await criar(tenant, faixa(base))).body as Faixa;

      const nova = (await criar(tenant, faixa(base, { optimalMax: '9' }))).body as Faixa;

      const { rows } = await db.owner.query<{ new_data: Record<string, unknown> }>(
        "SELECT new_data FROM audit_logs WHERE entity_id = $1 AND action = 'CREATE'",
        [nova.id],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]?.new_data).toMatchObject({ optimalMax: '9', closedRangeIds: [antiga.id] });
    });
  });

  describe('[RN-RANGE-02] coerência dos limites', () => {
    it.each([
      ['crítico mínimo acima do ótimo mínimo', { criticalMin: '6' }],
      ['ótimo mínimo acima do ótimo máximo', { optimalMin: '9' }],
      ['ótimo máximo acima do crítico máximo', { criticalMax: '8' }],
      ['idade mínima igual à máxima', { minAgeMonths: 12, maxAgeMonths: 12 }],
      ['limite com vírgula', { optimalMin: '5,5' }],
      ['limite numérico em vez de texto', { optimalMin: 5.5 }],
      ['sem nenhum limite nem texto', { optimalMin: null, optimalMax: null }],
      ['data de início informada pelo cliente', { validFrom: '2020-01-01T00:00:00Z' }],
    ])('recusa %s com 400', async (_caso, extra) => {
      const tenant = await f.tenant();

      expect((await criar(tenant, faixa(await alvo(tenant), extra))).status).toBe(400);
    });
  });

  describe('referências', () => {
    it('analito qualitativo não recebe faixa (422 RANGE_ANALYTE_NOT_NUMERIC)', async () => {
      const tenant = await f.tenant();
      const qualitativo = await f.analyte(tenant, {
        result_type: 'QUALITATIVE',
        qualitative_options: JSON.stringify([{ label: 'Negativo', isNormal: true }]),
      });

      const resposta = await criar(
        tenant,
        faixa({ analyteId: qualitativo, speciesId: await f.species(tenant) }),
      );

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'RANGE_ANALYTE_NOT_NUMERIC' });
    });

    it('analito de outro tenant dá 422 RANGE_ANALYTE_UNKNOWN', async () => {
      const tenant = await f.tenant();

      const resposta = await criar(
        tenant,
        faixa({ analyteId: await f.analyte(await f.tenant()), speciesId: await f.species(tenant) }),
      );

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'RANGE_ANALYTE_UNKNOWN' });
    });

    it('espécie de outro tenant dá 422 RANGE_SPECIES_UNKNOWN', async () => {
      const tenant = await f.tenant();

      const resposta = await criar(
        tenant,
        faixa({ analyteId: await f.analyte(tenant), speciesId: await f.species(await f.tenant()) }),
      );

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'RANGE_SPECIES_UNKNOWN' });
    });
  });

  describe('acesso', () => {
    it('criar exige reference_range.manage; catalog.manage não basta', async () => {
      const tenant = await f.tenant();

      const resposta = await criar(
        tenant,
        faixa(await alvo(tenant)),
        await token(tenant, ['catalog.manage']),
      );

      expect(resposta.status).toBe(403);
    });

    it('membro de clínica sem permissão lista; faixas de outro tenant não aparecem', async () => {
      const tenantA = await f.tenant();
      await criar(tenantA, faixa(await alvo(tenantA)));
      const tenantB = await f.tenant();

      const deA = await listar(tenantA, '', await token(tenantA, [], 'CLINIC'));
      const deB = await listar(tenantB);

      expect(deA.status).toBe(200);
      expect((deA.body as Pagina).items).toHaveLength(1);
      expect((deB.body as Pagina).items).toEqual([]);
    });

    it('não existe rota para alterar ou apagar faixa', async () => {
      const tenant = await f.tenant();
      const { id } = (await criar(tenant, faixa(await alvo(tenant)))).body as Faixa;

      const alterar = await http()
        .patch(`/reference-ranges/${id}`)
        .set('Authorization', `Bearer ${await rt(tenant)}`)
        .send({ optimalMax: '9' });
      const apagar = await http()
        .delete(`/reference-ranges/${id}`)
        .set('Authorization', `Bearer ${await rt(tenant)}`);

      expect(alterar.status).toBe(404);
      expect(apagar.status).toBe(404);
    });
  });

  describe('lista', () => {
    it('filtra por analito e espécie e pagina por cursor', async () => {
      const tenant = await f.tenant();
      const base = await alvo(tenant);
      for (const sex of ['M', 'F', 'ANY']) {
        await criar(tenant, faixa(base, { sex }));
      }
      await criar(tenant, faixa(await alvo(tenant)));
      const filtro = `analyteId=${base.analyteId}&speciesId=${base.speciesId}`;

      const primeira = (await listar(tenant, `?${filtro}&limit=2`)).body as Pagina;
      const segunda = (
        await listar(tenant, `?${filtro}&limit=2&cursor=${String(primeira.nextCursor)}`)
      ).body as Pagina;

      expect(segunda.nextCursor).toBeNull();
      expect([...primeira.items, ...segunda.items].map((r) => r.sex).sort()).toEqual([
        'ANY',
        'F',
        'M',
      ]);
    });

    it('filtro inválido dá 400', async () => {
      const tenant = await f.tenant();

      expect((await listar(tenant, '?analyteId=x')).status).toBe(400);
      expect((await listar(tenant, '?current=talvez')).status).toBe(400);
    });
  });
});
