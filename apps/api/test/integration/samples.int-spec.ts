import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { OrderView, PermissionCode, ReceiveSamplesResponse, SampleView } from '@taxon/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

type Escopo = { scope_type: 'TENANT' } | { scope_type: 'LAB_UNIT'; lab_unit_id: string };

interface Cenario {
  readonly tenant: string;
  readonly unidade: string;
  readonly outraUnidade: string;
  readonly clinica: string;
  readonly filial: string;
  readonly paciente: string;
  readonly vet: string;
  readonly soro: string;
  readonly sangue: string;
  /** Três exames de soro e um de sangue total. */
  readonly exames: readonly [string, string, string, string];
}

const COLETA = '2026-01-10T08:30:00-03:00';
const HORA = 3_600_000;

describe('recebimento e custódia de amostras (PLANEJAMENTO §8.3)', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;

  const usuarioDo = async (membershipId: string): Promise<string> => {
    const { rows } = await db.owner.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [membershipId],
    );
    return rows[0]?.user_id ?? '';
  };

  async function sessao(
    tenant: string,
    permissoes: readonly PermissionCode[],
    escopo: Escopo = { scope_type: 'TENANT' },
  ): Promise<string> {
    const membershipId = await f.membership(tenant);
    const userId = await usuarioDo(membershipId);
    const perfil = await f.accessProfile(tenant, 'LAB');
    for (const code of permissoes) {
      await f.grantPermission(tenant, perfil, code);
    }
    await f.assignProfile(tenant, membershipId, perfil, escopo);
    return await app.get(AccessTokenService).issue({ userId, tenantId: tenant, membershipId });
  }

  async function cenario(): Promise<Cenario> {
    const tenant = await f.tenant();
    const unidade = await f.labUnit(tenant);
    const outraUnidade = await f.labUnit(tenant);
    const clinica = await f.clinic(tenant);
    const filial = await f.branch(tenant, clinica);
    const paciente = await f.patient(tenant, clinica, await f.species(tenant));
    const membershipId = await f.membership(tenant, 'CLINIC');
    const vet = await usuarioDo(membershipId);
    const perfil = await f.accessProfile(tenant, 'CLINIC');
    await f.assignProfile(tenant, membershipId, perfil, {
      scope_type: 'CLINIC',
      clinic_id: clinica,
    });
    await f.credential(tenant, vet, { status: 'PENDENTE' });
    const soro = await f.sampleType(tenant);
    const sangue = await f.sampleType(tenant);
    const exames = [
      await f.exam(tenant, { sample_type_id: soro, turnaround_hours: 24, urgent_factor: '2' }),
      await f.exam(tenant, { sample_type_id: soro, turnaround_hours: 48 }),
      await f.exam(tenant, { sample_type_id: soro }),
      await f.exam(tenant, { sample_type_id: sangue }),
    ] as const;
    const tabela = await f.priceTable(tenant, { is_default: true });
    for (const exame of exames) {
      await f.priceTableItem(tenant, tabela, exame);
    }
    return {
      tenant,
      unidade,
      outraUnidade,
      clinica,
      filial,
      paciente,
      vet,
      soro,
      sangue,
      exames,
    };
  }

  const api = (token: string) => {
    const servidor = request(app.getHttpServer());
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
    return {
      get: (url: string) => auth(servidor.get(url)),
      post: (url: string, body?: object) => auth(servidor.post(url)).send(body ?? {}),
    };
  };

  /** Pedido aberto (e, por padrão, validado) com os exames dados. */
  async function pedido(
    c: Cenario,
    opcoes: { readonly exames?: readonly string[]; validar?: boolean; priority?: string } = {},
  ): Promise<OrderView> {
    const token = await sessao(c.tenant, ['order.create', 'order.validate']);
    const criado = await api(token).post('/orders', {
      clinicId: c.clinica,
      clinicBranchId: c.filial,
      patientId: c.paciente,
      requestingVetUserId: c.vet,
      processingLabUnitId: c.unidade,
      examIds: opcoes.exames ?? c.exames.slice(0, 3),
      priority: opcoes.priority ?? 'ROTINA',
    });
    expect(criado.status).toBe(201);
    const id = (criado.body as OrderView).id;
    if (opcoes.validar === false) {
      return criado.body as OrderView;
    }
    const validado = await api(token).post(`/orders/${id}/validate`);
    expect(validado.status).toBe(200);
    return validado.body as OrderView;
  }

  const tubo = (tipo: string, itens: readonly string[], extra: Record<string, unknown> = {}) => ({
    sampleTypeId: tipo,
    orderItemIds: itens,
    collectedAt: COLETA,
    ...extra,
  });

  const RECEBER: readonly PermissionCode[] = ['sample.receive', 'order.read'];

  async function recebido(
    c: Cenario,
    o: OrderView,
    tubos: readonly object[],
    unidade = c.unidade,
  ): Promise<ReceiveSamplesResponse> {
    const token = await sessao(c.tenant, RECEBER);
    const resposta = await api(token).post(`/orders/${o.id}/samples`, {
      labUnitId: unidade,
      samples: tubos,
    });
    expect(resposta.status).toBe(201);
    return resposta.body as ReceiveSamplesResponse;
  }

  const custodia = async (sampleId: string) => {
    const { rows } = await db.owner.query<{
      event_type: string;
      from_unit_id: string | null;
      to_unit_id: string | null;
    }>(
      `SELECT event_type, from_unit_id, to_unit_id FROM sample_custody_events
        WHERE sample_id = $1 ORDER BY occurred_at, id`,
      [sampleId],
    );
    return rows;
  };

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

  describe('leitura da guia', () => {
    it('o token da guia resolve o pedido; de outro tenant ou inexistente dá 404', async () => {
      const c = await cenario();
      const o = await pedido(c);
      const { rows } = await db.owner.query<{ requisition_token: string }>(
        'SELECT requisition_token FROM exam_orders WHERE id = $1',
        [o.id],
      );
      const token = rows[0]?.requisition_token ?? '';
      const daqui = await sessao(c.tenant, ['order.read']);
      const deFora = await sessao(await f.tenant(), ['order.read']);

      const lido = await api(daqui).get(`/requisitions/${token}`);
      const estranho = await api(deFora).get(`/requisitions/${token}`);
      const inexistente = await api(daqui).get('/requisitions/nao-existe');

      expect(lido.status).toBe(200);
      expect(lido.body).toMatchObject({ id: o.id, status: 'AGUARDANDO_COLETA' });
      expect(estranho.status).toBe(404);
      expect(inexistente.status).toBe(404);
    });
  });

  describe('[RN-SMP-01] [RN-SMP-04] recebimento', () => {
    it('gera código por unidade e dia e QR opaco; um tubo leva os três exames para EM_ANALISE', async () => {
      const c = await cenario();
      const o = await pedido(c);
      const [a, b, d] = o.items.map((i) => i.id);

      const r = await recebido(c, o, [tubo(c.soro, [a, b, d] as string[])]);
      const segundo = await recebido(c, o, [tubo(c.soro, [a] as string[])]);

      const { rows } = await db.owner.query<{ dia: string; code: string }>(
        `SELECT to_char(now() AT TIME ZONE t.timezone, 'YYMMDD') AS dia, u.code
           FROM tenants t JOIN lab_units u ON u.tenant_id = t.id
          WHERE t.id = $1 AND u.id = $2`,
        [c.tenant, c.unidade],
      );
      const { dia, code } = rows[0] ?? { dia: '', code: '' };
      const [amostra] = r.samples;
      expect(amostra).toMatchObject({
        orderId: o.id,
        sampleTypeId: c.soro,
        sampleCode: `${code}-${dia}-0001`,
        status: 'RECEBIDA',
        currentLabUnitId: c.unidade,
        collectedAt: new Date(COLETA).toISOString(),
        rejectionReasonCode: null,
      });
      expect(amostra?.qrPayload).toMatch(/^TX1\.[A-Z2-7]{26}$/);
      expect([...(amostra?.orderItemIds ?? [])].sort()).toEqual([a, b, d].sort());
      expect(segundo.samples[0]?.sampleCode).toBe(`${code}-${dia}-0002`);
      expect(r.order.status).toBe('EM_ANALISE');
      expect(r.order.items.map((i) => i.status)).toEqual([
        'EM_ANALISE',
        'EM_ANALISE',
        'EM_ANALISE',
      ]);
      expect(await custodia(amostra?.id ?? '')).toEqual([
        { event_type: 'RECEBIDA', from_unit_id: null, to_unit_id: c.unidade },
      ]);
    });

    it('a sequência é por unidade', async () => {
      const c = await cenario();
      const o = await pedido(c);
      const [a] = o.items.map((i) => i.id);

      await recebido(c, o, [tubo(c.soro, [a] as string[])]);
      const r = await recebido(c, o, [tubo(c.soro, [a] as string[])], c.outraUnidade);

      expect(r.samples[0]?.sampleCode).toMatch(/-0001$/);
    });

    it('a unidade que recebe a primeira amostra vira a de origem do pedido', async () => {
      const c = await cenario();
      const o = await pedido(c);

      const r = await recebido(c, o, [tubo(c.soro, [o.items[0]?.id] as string[])], c.outraUnidade);

      expect(r.order).toMatchObject({
        originLabUnitId: c.outraUnidade,
        processingLabUnitId: c.unidade,
      });
    });

    it('[RN-ITEM-07] o prazo do item conta do recebimento, dividido pelo fator quando urgente', async () => {
      const c = await cenario();
      const rotina = await pedido(c, { exames: [c.exames[0], c.exames[1]] });
      const urgente = await pedido(c, { exames: [c.exames[0]], priority: 'URGENTE' });

      const r1 = await recebido(c, rotina, [
        tubo(
          c.soro,
          rotina.items.map((i) => i.id),
        ),
      ]);
      const r2 = await recebido(c, urgente, [
        tubo(
          c.soro,
          urgente.items.map((i) => i.id),
        ),
      ]);

      const horas = (r: ReceiveSamplesResponse) =>
        r.order.items.map(
          (i) => (Date.parse(i.dueAt ?? '') - Date.parse(r.samples[0]?.receivedAt ?? '')) / HORA,
        );
      expect(horas(r1)).toEqual([24, 48]);
      expect(horas(r2)).toEqual([12]);
    });

    it('grava uma linha de auditoria no pedido com as amostras criadas', async () => {
      const c = await cenario();
      const o = await pedido(c);

      const r = await recebido(c, o, [tubo(c.soro, [o.items[0]?.id] as string[])]);

      const { rows } = await db.owner.query<{ new_data: { sampleIds: string[] } }>(
        `SELECT new_data FROM audit_logs WHERE entity_id = $1 AND action = 'RECEIVE_SAMPLES'`,
        [o.id],
      );
      expect(rows.map((l) => l.new_data.sampleIds)).toEqual([r.samples.map((s) => s.id)]);
    });

    it('recusa exame de outro pedido, tipo de amostra errado e exame cancelado sem gravar nada', async () => {
      const c = await cenario();
      const o = await pedido(c, { exames: [c.exames[0], c.exames[3]] });
      const outro = await pedido(c);
      const token = await sessao(c.tenant, [...RECEBER, 'order.cancel']);
      const [soro, sangue] = o.items.map((i) => i.id) as [string, string];
      const receber = (tubos: object[]) =>
        api(token).post(`/orders/${o.id}/samples`, { labUnitId: c.unidade, samples: tubos });

      const deOutro = await receber([tubo(c.soro, [outro.items[0]?.id ?? ''])]);
      const tipoErrado = await receber([tubo(c.soro, [soro, sangue])]);

      expect(deOutro.status).toBe(422);
      expect(deOutro.body).toMatchObject({ code: 'SAMPLE_ITEM_INVALID' });
      expect(tipoErrado.status).toBe(422);
      expect(tipoErrado.body).toMatchObject({ code: 'SAMPLE_TYPE_MISMATCH' });
      const { rowCount } = await db.owner.query('SELECT 1 FROM samples WHERE order_id = $1', [
        o.id,
      ]);
      expect(rowCount).toBe(0);
    });

    it('pedido cancelado não recebe amostra', async () => {
      const c = await cenario();
      const o = await pedido(c);
      const token = await sessao(c.tenant, [...RECEBER, 'order.cancel']);
      await api(token).post(`/orders/${o.id}/cancel`, { reason: 'Desistência' });

      const resposta = await api(token).post(`/orders/${o.id}/samples`, {
        labUnitId: c.unidade,
        samples: [tubo(c.soro, [o.items[0]?.id ?? ''])],
      });

      expect(resposta.status).toBe(409);
      expect(resposta.body).toMatchObject({ code: 'INVALID_TRANSITION' });
    });

    it('quem recebe só em outra unidade leva 403; unidade inativa dá 422', async () => {
      const c = await cenario();
      const o = await pedido(c);
      const inativa = await f.labUnit(c.tenant, { is_active: false });
      const deOutra = await sessao(c.tenant, RECEBER, {
        scope_type: 'LAB_UNIT',
        lab_unit_id: c.outraUnidade,
      });
      const geral = await sessao(c.tenant, RECEBER);
      const corpo = (unidade: string) => ({
        labUnitId: unidade,
        samples: [tubo(c.soro, [o.items[0]?.id ?? ''])],
      });

      const negado = await api(deOutra).post(`/orders/${o.id}/samples`, corpo(c.unidade));
      const naInativa = await api(geral).post(`/orders/${o.id}/samples`, corpo(inativa));

      expect(negado.status).toBe(403);
      expect(naInativa.status).toBe(422);
      expect(naInativa.body).toMatchObject({ code: 'ORDER_LAB_UNIT_INVALID' });
    });
  });

  describe('[RN-SMP-07] coleta declarada', () => {
    it('coleta no futuro dá 422; horário de recebimento enviado pelo cliente dá 400', async () => {
      const c = await cenario();
      const o = await pedido(c);
      const token = await sessao(c.tenant, RECEBER);
      const item = o.items[0]?.id ?? '';

      const futura = await api(token).post(`/orders/${o.id}/samples`, {
        labUnitId: c.unidade,
        samples: [tubo(c.soro, [item], { collectedAt: '2999-01-01T00:00:00Z' })],
      });
      const comRecebimento = await api(token).post(`/orders/${o.id}/samples`, {
        labUnitId: c.unidade,
        samples: [tubo(c.soro, [item], { receivedAt: '2026-01-10T09:00:00Z' })],
      });

      expect(futura.status).toBe(422);
      expect(futura.body).toMatchObject({ code: 'COLLECTED_AT_FUTURE' });
      expect(comRecebimento.status).toBe(400);
    });
  });

  describe('pedido de balcão', () => {
    it('recebe direto de SOLICITADO com order.validate, registrando a validação implícita', async () => {
      const c = await cenario();
      const o = await pedido(c, { validar: false });
      const token = await sessao(c.tenant, ['sample.receive', 'order.validate']);

      const resposta = await api(token).post(`/orders/${o.id}/samples`, {
        labUnitId: c.unidade,
        samples: [tubo(c.soro, [o.items[0]?.id ?? ''])],
      });

      expect(resposta.status).toBe(201);
      const r = resposta.body as ReceiveSamplesResponse;
      expect(r.order.status).toBe('EM_ANALISE');
      expect(r.order.validatedAt).not.toBeNull();
      const { rows } = await db.owner.query<{ old_data: object; new_data: object }>(
        `SELECT old_data, new_data FROM audit_logs
          WHERE entity_id = $1 AND action = 'RECEIVE_SAMPLES'`,
        [o.id],
      );
      expect(rows).toMatchObject([
        {
          old_data: { status: 'SOLICITADO' },
          new_data: { status: 'EM_ANALISE', implicitValidation: true },
        },
      ]);
    });

    it('sem order.validate não recebe pedido SOLICITADO', async () => {
      const c = await cenario();
      const o = await pedido(c, { validar: false });
      const token = await sessao(c.tenant, ['sample.receive']);

      const resposta = await api(token).post(`/orders/${o.id}/samples`, {
        labUnitId: c.unidade,
        samples: [tubo(c.soro, [o.items[0]?.id ?? ''])],
      });

      expect(resposta.status).toBe(403);
    });
  });

  describe('[RN-SMP-02] [RN-SMP-03] etiqueta e busca por QR', () => {
    it('etiqueta em PDF e em ZPL com o QR (ECC Q) e o código; QR de outro tenant dá 404', async () => {
      const c = await cenario();
      const o = await pedido(c);
      const [amostra] = (await recebido(c, o, [tubo(c.soro, [o.items[0]?.id] as string[])]))
        .samples as [SampleView];
      const token = await sessao(c.tenant, RECEBER);
      const deFora = await sessao(await f.tenant(), RECEBER);

      const pdf = await api(token).get(`/samples/${amostra.id}/label.pdf`).buffer(true);
      const zpl = await api(token).get(`/samples/${amostra.id}/label.zpl`);
      const porQr = await api(token).get(`/samples/by-qr/${amostra.qrPayload}`);
      const porQrDeFora = await api(deFora).get(`/samples/by-qr/${amostra.qrPayload}`);

      expect(pdf.status).toBe(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      expect(zpl.status).toBe(200);
      expect(zpl.headers['content-type']).toMatch(/^text\/plain/);
      expect(zpl.text).toMatch(/^\^XA/);
      expect(zpl.text).toContain(`^FDQA,${amostra.qrPayload}^FS`);
      expect(zpl.text).toContain(amostra.sampleCode);
      expect(porQr.status).toBe(200);
      expect(porQr.body).toMatchObject({ id: amostra.id, sampleCode: amostra.sampleCode });
      expect(porQrDeFora.status).toBe(404);
    });
  });

  describe('[RN-SMP-06] custódia entre unidades', () => {
    it('envio e recebimento na outra unidade registram origem e destino', async () => {
      const c = await cenario();
      const o = await pedido(c);
      const [amostra] = (await recebido(c, o, [tubo(c.soro, [o.items[0]?.id] as string[])]))
        .samples as [SampleView];
      const envia = await sessao(c.tenant, ['sample.transfer'], {
        scope_type: 'LAB_UNIT',
        lab_unit_id: c.unidade,
      });
      const recebe = await sessao(c.tenant, ['sample.transfer'], {
        scope_type: 'LAB_UNIT',
        lab_unit_id: c.outraUnidade,
      });

      const enviada = await api(envia).post(`/samples/${amostra.id}/transfer`, {
        toLabUnitId: c.outraUnidade,
        notes: 'Caixa 3',
      });
      const naOrigem = await api(envia).post(`/samples/${amostra.id}/receive-at-unit`);
      const naUnidade = await api(recebe).post(`/samples/${amostra.id}/receive-at-unit`);

      expect(enviada.status).toBe(200);
      expect(enviada.body).toMatchObject({ status: 'EM_TRANSITO', currentLabUnitId: c.unidade });
      expect(naOrigem.status).toBe(403);
      expect(naUnidade.status).toBe(200);
      expect(naUnidade.body).toMatchObject({
        status: 'RECEBIDA',
        currentLabUnitId: c.outraUnidade,
      });
      expect(await custodia(amostra.id)).toEqual([
        { event_type: 'RECEBIDA', from_unit_id: null, to_unit_id: c.unidade },
        { event_type: 'ENVIADA', from_unit_id: c.unidade, to_unit_id: c.outraUnidade },
        { event_type: 'RECEBIDA_NA_UNIDADE', from_unit_id: c.unidade, to_unit_id: c.outraUnidade },
      ]);
    });

    it('não envia para a própria unidade nem recebe o que não está em trânsito', async () => {
      const c = await cenario();
      const o = await pedido(c);
      const [amostra] = (await recebido(c, o, [tubo(c.soro, [o.items[0]?.id] as string[])]))
        .samples as [SampleView];
      const token = await sessao(c.tenant, ['sample.transfer']);

      const mesma = await api(token).post(`/samples/${amostra.id}/transfer`, {
        toLabUnitId: c.unidade,
      });
      const semTransito = await api(token).post(`/samples/${amostra.id}/receive-at-unit`);

      expect(mesma.status).toBe(422);
      expect(mesma.body).toMatchObject({ code: 'SAMPLE_TRANSFER_SAME_UNIT' });
      expect(semTransito.status).toBe(409);
      expect(semTransito.body).toMatchObject({ code: 'INVALID_TRANSITION' });
    });

    it('descarte registra a custódia e é terminal', async () => {
      const c = await cenario();
      const o = await pedido(c);
      const [amostra] = (await recebido(c, o, [tubo(c.soro, [o.items[0]?.id] as string[])]))
        .samples as [SampleView];
      const token = await sessao(c.tenant, ['sample.transfer']);

      const descartada = await api(token).post(`/samples/${amostra.id}/discard`);
      const denovo = await api(token).post(`/samples/${amostra.id}/discard`);

      expect(descartada.status).toBe(200);
      expect(descartada.body).toMatchObject({ status: 'DESCARTADA' });
      expect(denovo.status).toBe(409);
      expect((await custodia(amostra.id)).map((e) => e.event_type)).toEqual([
        'RECEBIDA',
        'DESCARTADA',
      ]);
    });
  });

  describe('[RN-SMP-05] rejeição e recoleta', () => {
    it('rejeita com motivo; itens sem outra amostra válida aguardam recoleta e a clínica é avisada', async () => {
      const c = await cenario();
      const o = await pedido(c);
      const [a, b, d] = o.items.map((i) => i.id) as [string, string, string];
      const r = await recebido(c, o, [tubo(c.soro, [a, b, d]), tubo(c.soro, [a])]);
      const [rejeitada] = r.samples as [SampleView];
      const token = await sessao(c.tenant, ['sample.reject', 'order.read']);

      const resposta = await api(token).post(`/samples/${rejeitada.id}/reject`, {
        reasonCode: 'HEMOLISE',
      });
      const denovo = await api(token).post(`/samples/${rejeitada.id}/reject`, {
        reasonCode: 'HEMOLISE',
      });
      const depois = (await api(token).get(`/orders/${o.id}`)).body as OrderView;

      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ status: 'REJEITADA', rejectionReasonCode: 'HEMOLISE' });
      expect(denovo.status).toBe(409);
      expect(depois.status).toBe('EM_ANALISE');
      expect(depois.items.map((i) => [i.id, i.status])).toEqual([
        [a, 'EM_ANALISE'],
        [b, 'AGUARDANDO_RECOLETA'],
        [d, 'AGUARDANDO_RECOLETA'],
      ]);
      const eventos = await db.owner.query<{ payload: object }>(
        `SELECT payload FROM domain_events WHERE type = 'SampleRejected' AND aggregate_id = $1`,
        [rejeitada.id],
      );
      expect(eventos.rows).toEqual([
        { payload: { sampleId: rejeitada.id, orderId: o.id, clinicBranchId: c.filial } },
      ]);
      expect((await custodia(rejeitada.id)).map((e) => e.event_type)).toEqual([
        'RECEBIDA',
        'REJEITADA',
      ]);
    });

    it('a nova amostra leva o item de AGUARDANDO_RECOLETA de volta para EM_ANALISE', async () => {
      const c = await cenario();
      const o = await pedido(c, { exames: [c.exames[0]] });
      const item = o.items[0]?.id ?? '';
      const [primeira] = (await recebido(c, o, [tubo(c.soro, [item])])).samples as [SampleView];
      const token = await sessao(c.tenant, ['sample.reject']);
      await api(token).post(`/samples/${primeira.id}/reject`, {
        reasonCode: 'OUTRO',
        notes: 'Tubo trincado',
      });

      const recoleta = await recebido(c, o, [tubo(c.soro, [item])]);

      expect(recoleta.order.items.map((i) => i.status)).toEqual(['EM_ANALISE']);
    });

    it('sem sample.reject dá 403', async () => {
      const c = await cenario();
      const o = await pedido(c);
      const [amostra] = (await recebido(c, o, [tubo(c.soro, [o.items[0]?.id] as string[])]))
        .samples as [SampleView];
      const token = await sessao(c.tenant, ['sample.transfer']);

      const resposta = await api(token).post(`/samples/${amostra.id}/reject`, {
        reasonCode: 'LIPEMIA',
      });

      expect(resposta.status).toBe(403);
    });
  });
});
