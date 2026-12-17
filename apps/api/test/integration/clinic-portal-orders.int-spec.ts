import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { OrderView, Page, PermissionCode } from '@taxon/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

type Escopo = Record<string, unknown>;

const DO_PORTAL: readonly PermissionCode[] = [
  'clinic.order.create',
  'clinic.order.read',
  'clinic.order.cancel',
];

describe('portal da clínica: pedidos e listas de apoio (PLANEJAMENTO §8.2, §14.2 e §15)', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;

  async function sessao(
    tenant: string,
    audiencia: 'LAB' | 'CLINIC',
    permissoes: readonly PermissionCode[],
    escopos: readonly Escopo[],
    credencial = false,
  ): Promise<{ token: string; userId: string }> {
    const membershipId = await f.membership(tenant, audiencia);
    const { rows } = await db.owner.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [membershipId],
    );
    const userId = rows[0]?.user_id ?? '';
    const perfil = await f.accessProfile(tenant, audiencia);
    for (const code of permissoes) {
      await f.grantPermission(tenant, perfil, code);
    }
    for (const escopo of escopos) {
      await f.assignProfile(tenant, membershipId, perfil, escopo);
    }
    if (credencial) {
      await f.credential(tenant, userId, { status: 'PENDENTE' });
    }
    const token = await app
      .get(AccessTokenService)
      .issue({ userId, tenantId: tenant, membershipId });
    return { token, userId };
  }

  const naClinica = (clinicId: string): Escopo => ({ scope_type: 'CLINIC', clinic_id: clinicId });
  const naFilial = (branchId: string): Escopo => ({
    scope_type: 'CLINIC_BRANCH',
    clinic_branch_id: branchId,
  });

  const api = (token: string) => {
    const servidor = request(app.getHttpServer());
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
    return {
      get: (url: string) => auth(servidor.get(url)),
      post: (url: string, corpo: object) => auth(servidor.post(url)).send(corpo),
    };
  };

  async function cenario() {
    const tenant = await f.tenant();
    const unidade = await f.labUnit(tenant, { name: 'Central' });
    await f.labUnit(tenant, { name: 'Desativada', is_active: false });
    const clinica = await f.clinic(tenant);
    const filial = await f.branch(tenant, clinica, { name: 'Matriz' });
    const outraFilial = await f.branch(tenant, clinica, { name: 'Zona Sul' });
    const concorrente = await f.clinic(tenant);
    const filialConcorrente = await f.branch(tenant, concorrente);
    const especie = await f.species(tenant);
    const paciente = await f.patient(tenant, clinica, especie);
    const hemograma = await f.exam(tenant, { code: 'HEMO', name: 'Hemograma' });
    const semPreco = await f.exam(tenant, { code: 'RARO', name: 'Raro' });
    await f.exam(tenant, { code: 'VELHO', name: 'Velho', is_active: false });
    const tabelaPadrao = await f.priceTable(tenant, { is_default: true });
    await f.priceTableItem(tenant, tabelaPadrao, hemograma, { price: '45.90' });
    const vet = await sessao(tenant, 'CLINIC', DO_PORTAL, [naClinica(clinica)], true);
    return {
      tenant,
      unidade,
      clinica,
      filial,
      outraFilial,
      concorrente,
      filialConcorrente,
      paciente,
      hemograma,
      semPreco,
      vet,
    };
  }

  type Cenario = Awaited<ReturnType<typeof cenario>>;

  const corpo = (c: Cenario, extra: Record<string, unknown> = {}) => ({
    clinicBranchId: c.filial,
    patientId: c.paciente,
    requestingVetUserId: c.vet.userId,
    processingLabUnitId: c.unidade,
    examIds: [c.hemograma],
    ...extra,
  });

  const abrir = async (c: Cenario, extra: Record<string, unknown> = {}) =>
    (await api(c.vet.token).post('/clinic/orders', corpo(c, extra))).body as OrderView;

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

  describe('abertura', () => {
    it('[RN-ORD-01] abre SOLICITADO na clínica da filial, com preço congelado e aviso à triagem', async () => {
      const c = await cenario();

      const r = await api(c.vet.token).post('/clinic/orders', corpo(c));

      expect(r.status).toBe(201);
      const pedido = r.body as OrderView;
      expect(pedido).toMatchObject({
        status: 'SOLICITADO',
        clinicId: c.clinica,
        clinicBranchId: c.filial,
        items: [{ examId: c.hemograma, unitPrice: '45.90', status: 'PENDENTE' }],
      });
      const { rows } = await db.owner.query(
        `SELECT 1 FROM domain_events WHERE aggregate_id = $1 AND type = 'OrderRequested'`,
        [pedido.id],
      );
      expect(rows).toHaveLength(1);
    });

    it('não aceita clínica no corpo nem filial fora do escopo', async () => {
      const c = await cenario();

      const comClinica = await api(c.vet.token).post(
        '/clinic/orders',
        corpo(c, { clinicId: c.clinica }),
      );
      const alheia = await api(c.vet.token).post(
        '/clinic/orders',
        corpo(c, { clinicBranchId: c.filialConcorrente }),
      );

      expect(comClinica.status).toBe(400);
      expect(alheia.status).toBe(403);
    });

    it('[RN-ORD-03] vet solicitante sem acesso à filial dá 422', async () => {
      const c = await cenario();
      const deOutra = await sessao(c.tenant, 'CLINIC', DO_PORTAL, [naClinica(c.concorrente)], true);

      const r = await api(c.vet.token).post(
        '/clinic/orders',
        corpo(c, { requestingVetUserId: deOutra.userId }),
      );

      expect(r.status).toBe(422);
      expect(r.body).toMatchObject({ code: 'REQUESTING_VET_INVALID' });
    });
  });

  describe('acompanhamento', () => {
    it('lista só os pedidos alcançados; quem tem uma filial vê só os dela', async () => {
      const c = await cenario();
      const daFilial = await abrir(c);
      const daOutra = await abrir(c, { clinicBranchId: c.outraFilial });
      const deFilial = await sessao(
        c.tenant,
        'CLINIC',
        ['clinic.order.read'],
        [naFilial(c.filial)],
      );
      const concorrente = await sessao(
        c.tenant,
        'CLINIC',
        ['clinic.order.read'],
        [naClinica(c.concorrente)],
      );

      const todos = await api(c.vet.token).get('/clinic/orders');
      const restrito = await api(deFilial.token).get('/clinic/orders');
      const nenhum = await api(concorrente.token).get('/clinic/orders');

      expect((todos.body as Page<OrderView>).items.map((o) => o.id)).toEqual([
        daOutra.id,
        daFilial.id,
      ]);
      expect((restrito.body as Page<OrderView>).items.map((o) => o.id)).toEqual([daFilial.id]);
      expect((nenhum.body as Page<OrderView>).items).toEqual([]);
    });

    it('pedido de outra clínica é 404; o da própria, 200', async () => {
      const c = await cenario();
      const pedido = await abrir(c);
      const concorrente = await sessao(
        c.tenant,
        'CLINIC',
        ['clinic.order.read'],
        [naClinica(c.concorrente)],
      );

      expect((await api(c.vet.token).get(`/clinic/orders/${pedido.id}`)).status).toBe(200);
      expect((await api(concorrente.token).get(`/clinic/orders/${pedido.id}`)).status).toBe(404);
    });

    it('imprime a guia depois da validação pelo laboratório', async () => {
      const c = await cenario();
      const pedido = await abrir(c);
      await db.owner.query(
        `UPDATE exam_orders SET status = 'AGUARDANDO_COLETA', validated_by = $2,
                validated_at = now() WHERE id = $1`,
        [pedido.id, c.vet.userId],
      );

      const r = await api(c.vet.token).get(`/clinic/orders/${pedido.id}/requisition.pdf`);

      expect(r.status).toBe(200);
      expect(r.headers['content-type']).toBe('application/pdf');
    });
  });

  describe('[RN-ORD-08] cancelamento pela clínica', () => {
    it('cancela antes do recebimento, com motivo', async () => {
      const c = await cenario();
      const pedido = await abrir(c);

      const r = await api(c.vet.token).post(`/clinic/orders/${pedido.id}/cancel`, {
        reason: 'Tutor desistiu',
      });

      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ status: 'CANCELADO', cancelReason: 'Tutor desistiu' });
    });

    it('depois do recebimento, só o laboratório cancela (403 para a clínica)', async () => {
      const c = await cenario();
      const pedido = await abrir(c);
      await db.owner.query(`UPDATE exam_orders SET status = 'EM_ANALISE' WHERE id = $1`, [
        pedido.id,
      ]);

      const r = await api(c.vet.token).post(`/clinic/orders/${pedido.id}/cancel`, {
        reason: 'Tutor desistiu',
      });

      expect(r.status).toBe(403);
    });
  });

  describe('listas de apoio do portal', () => {
    it('unidades ativas, filiais alcançadas, vets aptos e exames com preço da clínica', async () => {
      const c = await cenario();
      const { token } = await sessao(
        c.tenant,
        'CLINIC',
        ['clinic.order.create'],
        [naFilial(c.filial)],
      );
      const assistente = await sessao(
        c.tenant,
        'CLINIC',
        ['clinic.order.create'],
        [naFilial(c.filial)],
      );

      const unidades = await api(token).get('/clinic/lab-units');
      const filiais = await api(token).get('/clinic/branches');
      const vets = await api(token).get(`/clinic/vets?clinicBranchId=${c.filial}`);
      const exames = await api(token).get(`/clinic/exams?clinicBranchId=${c.filial}`);

      expect(unidades.body).toEqual([{ id: c.unidade, name: 'Central' }]);
      expect(filiais.body).toEqual([{ id: c.filial, clinicId: c.clinica, name: 'Matriz' }]);
      expect(vets.body).toEqual([{ userId: c.vet.userId, name: expect.any(String) as string }]);
      expect(vets.body).not.toContainEqual(expect.objectContaining({ userId: assistente.userId }));
      expect(exames.body).toEqual([
        { id: c.hemograma, code: 'HEMO', name: 'Hemograma', price: '45.90' },
      ]);
    });

    it('filial de outra clínica é 403 nas listas que pedem filial', async () => {
      const c = await cenario();

      const vets = await api(c.vet.token).get(`/clinic/vets?clinicBranchId=${c.filialConcorrente}`);
      const exames = await api(c.vet.token).get(
        `/clinic/exams?clinicBranchId=${c.filialConcorrente}`,
      );

      expect(vets.status).toBe(403);
      expect(exames.status).toBe(403);
    });
  });

  describe('listas de apoio do laboratório para abrir pedido', () => {
    it('quem tem order.create numa unidade lê clínicas, filiais, unidades e vets', async () => {
      const c = await cenario();
      const { token } = await sessao(
        c.tenant,
        'LAB',
        ['order.create'],
        [{ scope_type: 'LAB_UNIT', lab_unit_id: c.unidade }],
      );

      const clinicas = await api(token).get('/order-options/clinics');
      const filiais = await api(token).get(`/order-options/clinics/${c.clinica}/branches`);
      const unidades = await api(token).get('/order-options/lab-units');
      const vets = await api(token).get(`/order-options/vets?clinicBranchId=${c.filial}`);

      expect(clinicas.status).toBe(200);
      expect((clinicas.body as { id: string }[]).map((x) => x.id).sort()).toEqual(
        [c.clinica, c.concorrente].sort(),
      );
      expect(filiais.body).toEqual([
        { id: c.filial, clinicId: c.clinica, name: 'Matriz' },
        { id: c.outraFilial, clinicId: c.clinica, name: 'Zona Sul' },
      ]);
      expect(unidades.body).toEqual([{ id: c.unidade, name: 'Central' }]);
      expect((vets.body as { userId: string }[]).map((v) => v.userId)).toEqual([c.vet.userId]);
    });

    it('sem order.create não lê as listas', async () => {
      const c = await cenario();
      const { token } = await sessao(c.tenant, 'LAB', ['order.read'], [{ scope_type: 'TENANT' }]);

      expect((await api(token).get('/order-options/clinics')).status).toBe(403);
    });
  });
});
