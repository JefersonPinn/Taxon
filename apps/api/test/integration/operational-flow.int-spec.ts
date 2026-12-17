import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  OrderView,
  Page,
  PermissionCode,
  ReceiveSamplesResponse,
  SubmitResultsResponse,
  WorksheetView,
} from '@taxon/shared';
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

const COLETA = '2026-03-10T09:30:00-03:00';

/**
 * Aceite da Fase 4 (PLANEJAMENTO §16): o fluxo operacional inteiro pela API, da clínica que pede
 * ao laboratório que envia para liberação, e os caminhos alternativos.
 */
describe('fluxo operacional completo pela API (aceite da Fase 4)', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;

  async function sessao(
    tenant: string,
    audiencia: 'LAB' | 'CLINIC',
    permissoes: readonly PermissionCode[],
    escopo: Escopo,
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
    await f.assignProfile(tenant, membershipId, perfil, escopo);
    if (credencial) {
      await f.credential(tenant, userId, { status: 'PENDENTE' });
    }
    const token = await app
      .get(AccessTokenService)
      .issue({ userId, tenantId: tenant, membershipId });
    return { token, userId };
  }

  const api = (token: string) => {
    const servidor = request(app.getHttpServer());
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
    return {
      get: (url: string) => auth(servidor.get(url)),
      post: (url: string, corpo: object = {}) => auth(servidor.post(url)).send(corpo),
      put: (url: string, corpo: object) => auth(servidor.put(url)).send(corpo),
    };
  };

  /** Laboratório com uma unidade, uma clínica com filial e um hemograma simplificado. */
  async function laboratorio() {
    const tenant = await f.tenant();
    const criador = await f.user();
    const unidade = await f.labUnit(tenant);
    const clinica = await f.clinic(tenant);
    const filial = await f.branch(tenant, clinica);
    const especie = await f.species(tenant, { common_name: 'Cão' });
    const paciente = await f.patient(tenant, clinica, especie, {
      sex: 'M',
      birth_date: '2023-01-15',
    });
    const exame = await f.exam(tenant, { code: 'HEMO', name: 'Hemograma', turnaround_hours: 24 });
    const { rows } = await db.owner.query<{ sample_type_id: string }>(
      'SELECT sample_type_id FROM exams WHERE id = $1',
      [exame],
    );
    const tipoAmostra = rows[0]?.sample_type_id ?? '';
    const ht = await f.analyte(tenant, { code: 'HT', unit: '%' });
    const hem = await f.analyte(tenant, { code: 'HEM', unit: 'milhões/µL' });
    for (const [ordem, analito] of [ht, hem].entries()) {
      await db.owner.query(
        `INSERT INTO exam_analytes (tenant_id, exam_id, analyte_id, display_order)
         VALUES ($1, $2, $3, $4)`,
        [tenant, exame, analito, ordem + 1],
      );
    }
    await f.referenceRange(tenant, ht, especie, criador, {
      optimal_min: '37',
      optimal_max: '55',
      critical_min: '20',
      critical_max: '60',
    });
    const tabela = await f.priceTable(tenant, { is_default: true });
    await f.priceTableItem(tenant, tabela, exame, { price: '45.90' });

    const vet = await sessao(
      tenant,
      'CLINIC',
      ['clinic.order.create', 'clinic.order.read', 'clinic.order.cancel', 'clinic.patient.read'],
      { scope_type: 'CLINIC', clinic_id: clinica },
      true,
    );
    const naUnidade = { scope_type: 'LAB_UNIT', lab_unit_id: unidade };
    const triagem = await sessao(tenant, 'LAB', ['order.read', 'order.validate'], naUnidade);
    const recepcao = await sessao(
      tenant,
      'LAB',
      ['order.read', 'sample.receive', 'sample.reject'],
      naUnidade,
    );
    const balcao = await sessao(
      tenant,
      'LAB',
      ['order.read', 'order.validate', 'sample.receive'],
      naUnidade,
    );
    const analista = await sessao(
      tenant,
      'LAB',
      ['order.read', 'result.enter', 'result.submit'],
      naUnidade,
    );
    const gerente = await sessao(tenant, 'LAB', ['order.read', 'order.cancel'], naUnidade);
    return {
      tenant,
      unidade,
      filial,
      paciente,
      exame,
      tipoAmostra,
      ht,
      hem,
      vet,
      triagem,
      recepcao,
      balcao,
      analista,
      gerente,
    };
  }

  type Lab = Awaited<ReturnType<typeof laboratorio>>;

  async function pedidoDaClinica(l: Lab): Promise<OrderView> {
    const r = await api(l.vet.token).post('/clinic/orders', {
      clinicBranchId: l.filial,
      patientId: l.paciente,
      requestingVetUserId: l.vet.userId,
      processingLabUnitId: l.unidade,
      examIds: [l.exame],
    });
    expect(r.status).toBe(201);
    return r.body as OrderView;
  }

  const item = (pedido: OrderView) => pedido.items[0]?.id ?? '';

  async function tokenDaGuia(pedido: OrderView): Promise<string> {
    const { rows } = await db.owner.query<{ requisition_token: string }>(
      'SELECT requisition_token FROM exam_orders WHERE id = $1',
      [pedido.id],
    );
    return rows[0]?.requisition_token ?? '';
  }

  const receber = (l: Lab, token: string, pedido: OrderView) =>
    api(token).post(`/orders/${pedido.id}/samples`, {
      labUnitId: l.unidade,
      samples: [{ sampleTypeId: l.tipoAmostra, orderItemIds: [item(pedido)], collectedAt: COLETA }],
    });

  const digitar = (l: Lab, pedido: OrderView, ht: string, hem: string) =>
    api(l.analista.token).put(`/order-items/${item(pedido)}/results`, {
      results: [
        { analyteId: l.ht, value: ht },
        { analyteId: l.hem, value: hem },
      ],
    });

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

  it('caminho feliz: a clínica pede, o lab valida, recebe, digita e envia para liberação', async () => {
    const l = await laboratorio();

    const pedido = await pedidoDaClinica(l);
    const validado = await api(l.triagem.token).post(`/orders/${pedido.id}/validate`);
    const guia = await api(l.vet.token).get(`/clinic/orders/${pedido.id}/requisition.pdf`);
    const lido = await api(l.recepcao.token).get(`/requisitions/${await tokenDaGuia(pedido)}`);
    const recebido = await receber(l, l.recepcao.token, pedido);
    const amostra = (recebido.body as ReceiveSamplesResponse).samples[0];
    const etiqueta = await api(l.recepcao.token).get(`/samples/${amostra?.id ?? ''}/label.pdf`);
    const digitado = await digitar(l, pedido, '30', '6.5');
    const enviado = await api(l.analista.token).post(`/order-items/${item(pedido)}/submit`);
    const visto = await api(l.vet.token).get(`/clinic/orders/${pedido.id}`);
    const historico = await api(l.vet.token).get(`/clinic/patients/${l.paciente}/history`);

    expect(pedido).toMatchObject({ status: 'SOLICITADO', items: [{ unitPrice: '45.90' }] });
    expect(validado.body).toMatchObject({ status: 'AGUARDANDO_COLETA' });
    expect(guia.status).toBe(200);
    expect(lido.body).toMatchObject({ id: pedido.id });
    expect(recebido.status).toBe(201);
    expect((recebido.body as ReceiveSamplesResponse).order).toMatchObject({
      status: 'EM_ANALISE',
      items: [{ status: 'EM_ANALISE', dueAt: expect.any(String) as string }],
    });
    expect(etiqueta.status).toBe(200);
    expect(digitado.status).toBe(200);
    const ht = (digitado.body as WorksheetView).analytes.find((a) => a.analyteId === l.ht);
    expect(ht?.result).toMatchObject({ rangeStatus: 'ABAIXO', patientAgeMonths: 37 });
    expect(enviado.status).toBe(200);
    expect((enviado.body as SubmitResultsResponse).worksheet.status).toBe('AGUARDANDO_LIBERACAO');
    expect(visto.body).toMatchObject({
      status: 'EM_ANALISE',
      items: [{ status: 'AGUARDANDO_LIBERACAO' }],
    });
    expect((historico.body as Page<OrderView>).items.map((o) => o.id)).toEqual([pedido.id]);

    const { rows: trilha } = await db.owner.query<{ entity: string; action: string }>(
      `SELECT entity_name AS entity, action FROM audit_logs
        WHERE entity_id = ANY($1::uuid[]) ORDER BY seq`,
      [[pedido.id, item(pedido)]],
    );
    expect(trilha.map((t) => `${t.entity}.${t.action}`)).toEqual([
      'exam_order.CREATE',
      'exam_order.VALIDATE',
      'exam_order.RECEIVE_SAMPLES',
      'exam_order_item.ENTER_RESULTS',
      'exam_order_item.SUBMIT',
    ]);
    const { rows: amostras } = await db.owner.query<{ status: string }>(
      'SELECT status FROM samples WHERE order_id = $1',
      [pedido.id],
    );
    expect(amostras).toEqual([{ status: 'EM_PROCESSAMENTO' }]);
  });

  it('rejeição → recoleta: o exame espera nova amostra, sem reiniciar o prazo', async () => {
    const l = await laboratorio();
    const pedido = await pedidoDaClinica(l);
    await api(l.triagem.token).post(`/orders/${pedido.id}/validate`);
    const primeiro = (await receber(l, l.recepcao.token, pedido)).body as ReceiveSamplesResponse;
    const prazo = primeiro.order.items[0]?.dueAt;

    const rejeitada = await api(l.recepcao.token).post(
      `/samples/${primeiro.samples[0]?.id ?? ''}/reject`,
      { reasonCode: 'HEMOLISE' },
    );
    const aguardando = await api(l.vet.token).get(`/clinic/orders/${pedido.id}`);
    const recoleta = (await receber(l, l.recepcao.token, pedido)).body as ReceiveSamplesResponse;
    const digitado = await digitar(l, pedido, '45', '6.5');
    const enviado = await api(l.analista.token).post(`/order-items/${item(pedido)}/submit`);

    expect(rejeitada.status).toBe(200);
    expect(aguardando.body).toMatchObject({ items: [{ status: 'AGUARDANDO_RECOLETA' }] });
    expect(recoleta.order.items[0]).toMatchObject({ status: 'EM_ANALISE', dueAt: prazo });
    expect(digitado.status).toBe(200);
    expect(enviado.status).toBe(200);
    const { rows } = await db.owner.query(
      `SELECT 1 FROM domain_events WHERE aggregate_id = $1 AND type = 'SampleRejected'`,
      [primeiro.samples[0]?.id],
    );
    expect(rows).toHaveLength(1);
  });

  describe('cancelamentos permitidos e negados', () => {
    it('a clínica cancela antes do recebimento', async () => {
      const l = await laboratorio();
      const pedido = await pedidoDaClinica(l);

      const r = await api(l.vet.token).post(`/clinic/orders/${pedido.id}/cancel`, {
        reason: 'Tutor desistiu',
      });

      expect(r.body).toMatchObject({ status: 'CANCELADO', items: [{ status: 'CANCELADO' }] });
    });

    it('depois do recebimento a clínica não cancela, o lab cancela e não há segundo cancelamento', async () => {
      const l = await laboratorio();
      const pedido = await pedidoDaClinica(l);
      await api(l.triagem.token).post(`/orders/${pedido.id}/validate`);
      await receber(l, l.recepcao.token, pedido);

      const pelaClinica = await api(l.vet.token).post(`/clinic/orders/${pedido.id}/cancel`, {
        reason: 'Tutor desistiu',
      });
      const peloLab = await api(l.gerente.token).post(`/orders/${pedido.id}/cancel`, {
        reason: 'Amostra insuficiente para repetir',
      });
      const deNovo = await api(l.gerente.token).post(`/orders/${pedido.id}/cancel`, {
        reason: 'Outra vez',
      });

      expect(pelaClinica.status).toBe(403);
      expect(peloLab.body).toMatchObject({ status: 'CANCELADO', items: [{ status: 'CANCELADO' }] });
      expect(deNovo.status).toBe(409);
    });

    it('exame enviado para liberação não volta a ser digitado sem devolução', async () => {
      const l = await laboratorio();
      const pedido = await pedidoDaClinica(l);
      await api(l.triagem.token).post(`/orders/${pedido.id}/validate`);
      await receber(l, l.recepcao.token, pedido);
      await digitar(l, pedido, '45', '6.5');
      await api(l.analista.token).post(`/order-items/${item(pedido)}/submit`);

      const r = await digitar(l, pedido, '46', '6.5');

      expect(r.status).toBe(409);
    });
  });

  describe('[RN-ORD-06] pedido de balcão', () => {
    it('o lab recebe o pedido SOLICITADO direto, com a validação implícita auditada', async () => {
      const l = await laboratorio();
      const pedido = await pedidoDaClinica(l);

      const r = await receber(l, l.balcao.token, pedido);

      expect(r.status).toBe(201);
      expect((r.body as ReceiveSamplesResponse).order).toMatchObject({
        status: 'EM_ANALISE',
        validatedAt: expect.any(String) as string,
      });
      const { rows } = await db.owner.query<{ implicit: boolean }>(
        `SELECT (new_data ->> 'implicitValidation')::boolean AS implicit FROM audit_logs
          WHERE entity_id = $1 AND action = 'RECEIVE_SAMPLES'`,
        [pedido.id],
      );
      expect(rows).toEqual([{ implicit: true }]);
    });

    it('sem order.validate, quem só recebe não pula a validação', async () => {
      const l = await laboratorio();
      const pedido = await pedidoDaClinica(l);

      const r = await receber(l, l.recepcao.token, pedido);

      expect(r.status).toBe(403);
    });
  });
});
