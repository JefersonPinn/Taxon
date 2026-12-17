import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { ClinicBranchView, ClinicView, PermissionCode } from '@taxon/shared';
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

const CLINICA = { legalName: 'Clínica Vet Ltda', tradeName: 'Vet Center' };

describe('cadastro de clínicas e filiais', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;

  const http = () => request(app.getHttpServer());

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

  const gerente = (tenant: string) => token(tenant, ['clinic.manage']);

  const enviar = async (
    metodo: 'get' | 'post' | 'patch',
    tenant: string,
    url: string,
    corpo?: Record<string, unknown>,
    t?: string,
  ) => {
    const cliente = http();
    const req = cliente[metodo](url).set('Authorization', `Bearer ${t ?? (await gerente(tenant))}`);
    return corpo === undefined ? await req : await req.send(corpo);
  };

  const criarClinica = async (tenant: string, corpo: Record<string, unknown> = CLINICA) =>
    enviar('post', tenant, '/clinics', corpo);

  const novaClinica = async (tenant: string) =>
    ((await criarClinica(tenant)).body as ClinicView).id;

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

  describe('clínicas', () => {
    it('devolve a clínica criada com os modos padrão', async () => {
      const resposta = await criarClinica(await f.tenant(), {
        ...CLINICA,
        cnpj: '11.222.333/0001-81',
      });

      expect(resposta.status).toBe(201);
      expect(resposta.body).toEqual({
        id: expect.any(String) as string,
        legalName: 'Clínica Vet Ltda',
        tradeName: 'Vet Center',
        cnpj: '11222333000181',
        billingMode: 'CONSOLIDATED',
        defaultHeaderMode: 'LAB_DEFAULT',
        priceTableId: null,
        isActive: true,
      });
    });

    it('lista só as clínicas do próprio tenant, em páginas por cursor', async () => {
      const [tenant, outro] = [await f.tenant(), await f.tenant()];
      for (const nome of ['A', 'B', 'C']) {
        await criarClinica(tenant, { legalName: `${nome} Ltda`, tradeName: nome });
      }
      await criarClinica(outro, { legalName: 'X Ltda', tradeName: 'X' });

      const primeira = (await enviar('get', tenant, '/clinics?limit=2')).body as Pagina<ClinicView>;
      const segunda = (
        await enviar('get', tenant, `/clinics?limit=2&cursor=${String(primeira.nextCursor)}`)
      ).body as Pagina<ClinicView>;

      expect(primeira.items).toHaveLength(2);
      expect(segunda.nextCursor).toBeNull();
      expect([...primeira.items, ...segunda.items].map((c) => c.tradeName).sort()).toEqual([
        'A',
        'B',
        'C',
      ]);
    });

    it('altera o modo de faturamento e desativa, auditando só os campos enviados', async () => {
      const tenant = await f.tenant();
      const id = await novaClinica(tenant);

      const resposta = await enviar('patch', tenant, `/clinics/${id}`, {
        billingMode: 'BY_BRANCH',
        isActive: false,
      });

      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ billingMode: 'BY_BRANCH', isActive: false });
      const { rows } = await db.owner.query<{ old_data: unknown; new_data: unknown }>(
        "SELECT old_data, new_data FROM audit_logs WHERE entity_id = $1 AND action = 'UPDATE'",
        [id],
      );
      expect(rows).toEqual([
        {
          old_data: { billingMode: 'CONSOLIDATED', isActive: true },
          new_data: { billingMode: 'BY_BRANCH', isActive: false },
        },
      ]);
    });

    it('clínica de outro tenant responde 404', async () => {
      const id = await novaClinica(await f.tenant());

      const resposta = await enviar('patch', await f.tenant(), `/clinics/${id}`, {
        isActive: false,
      });

      expect(resposta.status).toBe(404);
      expect(resposta.body).toMatchObject({ code: 'CLINIC_NOT_FOUND' });
    });

    it.each([
      ['listar', 'get' as const, '/clinics', undefined],
      ['cadastrar', 'post' as const, '/clinics', CLINICA],
    ])('%s exige clinic.manage', async (_acao, metodo, url, corpo) => {
      const tenant = await f.tenant();

      const resposta = await enviar(
        metodo,
        tenant,
        url,
        corpo,
        await token(tenant, ['lab_unit.manage']),
      );

      expect(resposta.status).toBe(403);
    });

    it('recusa CNPJ inválido com 400', async () => {
      const resposta = await criarClinica(await f.tenant(), { ...CLINICA, cnpj: '11222333000182' });

      expect(resposta.status).toBe(400);
    });
  });

  describe('filiais', () => {
    const filiais = (clinica: string) => `/clinics/${clinica}/branches`;

    it('cria a filial ligada à clínica da rota, herdando o cabeçalho quando não informado', async () => {
      const tenant = await f.tenant();
      const clinica = await novaClinica(tenant);

      const resposta = await enviar('post', tenant, filiais(clinica), {
        name: 'Matriz',
        email: 'Contato@Vet.com',
      });

      expect(resposta.status).toBe(201);
      expect(resposta.body).toEqual({
        id: expect.any(String) as string,
        clinicId: clinica,
        name: 'Matriz',
        cnpj: null,
        address: null,
        phone: null,
        email: 'contato@vet.com',
        headerMode: null,
        isActive: true,
      });
    });

    it('lista só as filiais da clínica da rota', async () => {
      const tenant = await f.tenant();
      const [c1, c2] = [await novaClinica(tenant), await novaClinica(tenant)];
      await enviar('post', tenant, filiais(c1), { name: 'Matriz' });
      await enviar('post', tenant, filiais(c1), { name: 'Centro' });
      await enviar('post', tenant, filiais(c2), { name: 'Outra' });

      const resposta = await enviar('get', tenant, filiais(c1));

      expect(resposta.status).toBe(200);
      expect((resposta.body as Pagina<ClinicBranchView>).items.map((b) => b.name).sort()).toEqual([
        'Centro',
        'Matriz',
      ]);
    });

    it('altera o cabeçalho e desativa a filial', async () => {
      const tenant = await f.tenant();
      const clinica = await novaClinica(tenant);
      const { id } = (await enviar('post', tenant, filiais(clinica), { name: 'Matriz' }))
        .body as ClinicBranchView;

      const resposta = await enviar('patch', tenant, `${filiais(clinica)}/${id}`, {
        headerMode: 'CO_BRANDED',
        isActive: false,
      });

      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ headerMode: 'CO_BRANDED', isActive: false });
    });

    it('filial acessada pela rota de outra clínica responde 404', async () => {
      const tenant = await f.tenant();
      const [c1, c2] = [await novaClinica(tenant), await novaClinica(tenant)];
      const { id } = (await enviar('post', tenant, filiais(c1), { name: 'Matriz' }))
        .body as ClinicBranchView;

      const resposta = await enviar('patch', tenant, `${filiais(c2)}/${id}`, { isActive: false });

      expect(resposta.status).toBe(404);
      expect(resposta.body).toMatchObject({ code: 'CLINIC_BRANCH_NOT_FOUND' });
    });

    it.each([
      ['listar', 'get' as const, undefined],
      ['cadastrar', 'post' as const, { name: 'Matriz' }],
    ])('%s filial de clínica de outro tenant responde 404', async (_acao, metodo, corpo) => {
      const clinica = await novaClinica(await f.tenant());

      const resposta = await enviar(metodo, await f.tenant(), filiais(clinica), corpo);

      expect(resposta.status).toBe(404);
      expect(resposta.body).toMatchObject({ code: 'CLINIC_NOT_FOUND' });
    });

    it('cadastrar filial exige clinic.manage', async () => {
      const tenant = await f.tenant();
      const clinica = await novaClinica(tenant);

      const resposta = await enviar(
        'post',
        tenant,
        filiais(clinica),
        { name: 'Matriz' },
        await token(tenant, ['lab_unit.manage']),
      );

      expect(resposta.status).toBe(403);
    });
  });
});
