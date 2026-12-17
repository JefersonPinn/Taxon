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

type Escopo = { scope_type: 'TENANT' } | { scope_type: 'LAB_UNIT'; lab_unit_id: string };

interface Cenario {
  readonly tenant: string;
  readonly unidade: string;
  readonly outraUnidade: string;
  readonly clinica: string;
  readonly filial: string;
  readonly paciente: string;
  readonly vet: string;
  readonly hemograma: string;
  readonly glicose: string;
  readonly tabelaPadrao: string;
}

const MOTIVO = 'Clínica desistiu do exame';

describe('pedidos pelo laboratório (PLANEJAMENTO §8.2)', () => {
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

  /** Vet da clínica: vínculo CLINIC com perfil no escopo dado e, por padrão, credencial pendente. */
  async function vetDaClinica(
    tenant: string,
    escopo: Record<string, unknown>,
    credencial: Record<string, unknown> | null = { status: 'PENDENTE' },
  ): Promise<string> {
    const membershipId = await f.membership(tenant, 'CLINIC');
    const userId = await usuarioDo(membershipId);
    const perfil = await f.accessProfile(tenant, 'CLINIC');
    await f.grantPermission(tenant, perfil, 'clinic.order.create');
    await f.assignProfile(tenant, membershipId, perfil, escopo);
    if (credencial !== null) {
      await f.credential(tenant, userId, credencial);
    }
    return userId;
  }

  async function cenario(): Promise<Cenario> {
    const tenant = await f.tenant();
    const unidade = await f.labUnit(tenant);
    const outraUnidade = await f.labUnit(tenant);
    const clinica = await f.clinic(tenant);
    const filial = await f.branch(tenant, clinica);
    const especie = await f.species(tenant);
    const paciente = await f.patient(tenant, clinica, especie);
    const vet = await vetDaClinica(tenant, { scope_type: 'CLINIC', clinic_id: clinica });
    const hemograma = await f.exam(tenant, { name: 'Hemograma', turnaround_hours: 24 });
    const glicose = await f.exam(tenant, { name: 'Glicose' });
    const tabelaPadrao = await f.priceTable(tenant, { is_default: true });
    await f.priceTableItem(tenant, tabelaPadrao, hemograma, { price: '45.90' });
    await f.priceTableItem(tenant, tabelaPadrao, glicose, { price: '12.00' });
    return {
      tenant,
      unidade,
      outraUnidade,
      clinica,
      filial,
      paciente,
      vet,
      hemograma,
      glicose,
      tabelaPadrao,
    };
  }

  const corpo = (c: Cenario, extra: Record<string, unknown> = {}) => ({
    clinicId: c.clinica,
    clinicBranchId: c.filial,
    patientId: c.paciente,
    requestingVetUserId: c.vet,
    processingLabUnitId: c.unidade,
    examIds: [c.hemograma, c.glicose],
    ...extra,
  });

  const api = (token: string) => {
    const servidor = request(app.getHttpServer());
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
    return {
      get: (url: string) => auth(servidor.get(url)),
      post: (url: string, body?: object) => auth(servidor.post(url)).send(body ?? {}),
    };
  };

  const CRIAR: readonly PermissionCode[] = ['order.create', 'order.read'];

  async function criado(c: Cenario, extra: Record<string, unknown> = {}): Promise<OrderView> {
    const token = await sessao(c.tenant, CRIAR);
    const resposta = await api(token).post('/orders', corpo(c, extra));
    expect(resposta.status).toBe(201);
    return resposta.body as OrderView;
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

  describe('criação', () => {
    it('cria o pedido SOLICITADO com número sequencial, itens PENDENTE e auditoria', async () => {
      const c = await cenario();
      const token = await sessao(c.tenant, CRIAR);

      const primeiro = await api(token).post('/orders', corpo(c, { priority: 'URGENTE' }));
      const segundo = await api(token).post('/orders', corpo(c, { examIds: [c.glicose] }));

      expect(primeiro.status).toBe(201);
      const pedido = primeiro.body as OrderView;
      expect(pedido).toMatchObject({
        status: 'SOLICITADO',
        priority: 'URGENTE',
        clinicId: c.clinica,
        clinicBranchId: c.filial,
        patientId: c.paciente,
        requestingVetUserId: c.vet,
        originLabUnitId: c.unidade,
        processingLabUnitId: c.unidade,
        clinicalHistory: null,
        validatedAt: null,
      });
      expect(pedido.items.map((i) => [i.examName, i.status, i.dueAt])).toEqual([
        ['Hemograma', 'PENDENTE', null],
        ['Glicose', 'PENDENTE', null],
      ]);
      expect((segundo.body as OrderView).orderNumber).toBe(pedido.orderNumber + 1);
      const { rows } = await db.owner.query(
        `SELECT action, permission_used FROM audit_logs
          WHERE tenant_id = $1 AND entity_name = 'exam_order' AND entity_id = $2`,
        [c.tenant, pedido.id],
      );
      expect(rows).toEqual([{ action: 'CREATE', permission_used: 'order.create' }]);
    });

    describe('[RN-ORD-01] criação congela o preço', () => {
      it('usa a tabela padrão quando a clínica não tem tabela própria', async () => {
        const c = await cenario();

        const pedido = await criado(c);

        expect(pedido.items.map((i) => i.unitPrice)).toEqual(['45.90', '12.00']);
      });

      it('usa a tabela da clínica quando ela tem o exame, e a padrão para o resto', async () => {
        const c = await cenario();
        const propria = await f.priceTable(c.tenant);
        await f.priceTableItem(c.tenant, propria, c.hemograma, { price: '39.00' });
        await db.owner.query('UPDATE clinics SET price_table_id = $1 WHERE id = $2', [
          propria,
          c.clinica,
        ]);

        const pedido = await criado(c);

        expect(pedido.items.map((i) => i.unitPrice)).toEqual(['39.00', '12.00']);
      });

      it('mudar o preço depois não altera o pedido', async () => {
        const c = await cenario();
        const pedido = await criado(c);
        await db.owner.query(
          `UPDATE price_table_items SET valid_to = now() WHERE price_table_id = $1`,
          [c.tabelaPadrao],
        );
        await f.priceTableItem(c.tenant, c.tabelaPadrao, c.hemograma, { price: '99.00' });
        const token = await sessao(c.tenant, ['order.read']);

        const lido = await api(token).get(`/orders/${pedido.id}`);

        expect((lido.body as OrderView).items[0]?.unitPrice).toBe('45.90');
      });
    });

    describe('[RN-ORD-02] sem preço, bloqueia', () => {
      it('exame fora das tabelas dá PRICE_NOT_FOUND e nada é gravado', async () => {
        const c = await cenario();
        const semPreco = await f.exam(c.tenant);
        const token = await sessao(c.tenant, CRIAR);

        const resposta = await api(token).post('/orders', corpo(c, { examIds: [semPreco] }));

        expect(resposta.status).toBe(422);
        expect(resposta.body).toMatchObject({ code: 'PRICE_NOT_FOUND' });
        const { rowCount } = await db.owner.query(
          'SELECT 1 FROM exam_orders WHERE tenant_id = $1',
          [c.tenant],
        );
        expect(rowCount).toBe(0);
      });

      it('preço encerrado não vale', async () => {
        const c = await cenario();
        await db.owner.query(`UPDATE price_table_items SET valid_to = now() WHERE exam_id = $1`, [
          c.glicose,
        ]);
        const token = await sessao(c.tenant, CRIAR);

        const resposta = await api(token).post('/orders', corpo(c));

        expect(resposta.body).toMatchObject({ code: 'PRICE_NOT_FOUND' });
      });
    });

    describe('[RN-ORD-03] vet solicitante', () => {
      it('aceita vet com perfil só na filial do pedido', async () => {
        const c = await cenario();
        const vetDaFilial = await vetDaClinica(c.tenant, {
          scope_type: 'CLINIC_BRANCH',
          clinic_branch_id: c.filial,
        });

        const pedido = await criado(c, { requestingVetUserId: vetDaFilial });

        expect(pedido.requestingVetUserId).toBe(vetDaFilial);
      });

      it.each([
        ['sem credencial', 'sem'],
        ['com credencial suspensa', 'suspensa'],
        ['de outra filial', 'outra-filial'],
        ['de outra clínica', 'outra-clinica'],
        ['do laboratório', 'lab'],
      ])('recusa vet %s com REQUESTING_VET_INVALID', async (_caso, tipo) => {
        const c = await cenario();
        const outraFilial = await f.branch(c.tenant, c.clinica);
        const outraClinica = await f.clinic(c.tenant);
        const vet =
          tipo === 'sem'
            ? await vetDaClinica(c.tenant, { scope_type: 'CLINIC', clinic_id: c.clinica }, null)
            : tipo === 'suspensa'
              ? await vetDaClinica(
                  c.tenant,
                  { scope_type: 'CLINIC', clinic_id: c.clinica },
                  { status: 'SUSPENSA' },
                )
              : tipo === 'outra-filial'
                ? await vetDaClinica(c.tenant, {
                    scope_type: 'CLINIC_BRANCH',
                    clinic_branch_id: outraFilial,
                  })
                : tipo === 'outra-clinica'
                  ? await vetDaClinica(c.tenant, { scope_type: 'CLINIC', clinic_id: outraClinica })
                  : await usuarioDo(await f.membership(c.tenant, 'LAB'));
        const token = await sessao(c.tenant, CRIAR);

        const resposta = await api(token).post('/orders', corpo(c, { requestingVetUserId: vet }));

        expect(resposta.status).toBe(422);
        expect(resposta.body).toMatchObject({ code: 'REQUESTING_VET_INVALID' });
      });
    });

    it('recusa paciente de outra clínica, filial de outra clínica e exame inativo', async () => {
      const c = await cenario();
      const outraClinica = await f.clinic(c.tenant);
      const filialAlheia = await f.branch(c.tenant, outraClinica);
      const pacienteAlheio = await f.patient(c.tenant, outraClinica, await f.species(c.tenant));
      const inativo = await f.exam(c.tenant, { is_active: false });
      await f.priceTableItem(c.tenant, c.tabelaPadrao, inativo);
      const token = await sessao(c.tenant, CRIAR);

      const respostas = await Promise.all([
        api(token).post('/orders', corpo(c, { patientId: pacienteAlheio })),
        api(token).post('/orders', corpo(c, { clinicBranchId: filialAlheia })),
        api(token).post('/orders', corpo(c, { examIds: [inativo] })),
      ]);

      expect(respostas.map((r) => [r.status, (r.body as { code: string }).code])).toEqual([
        [422, 'ORDER_PATIENT_INVALID'],
        [422, 'ORDER_BRANCH_INVALID'],
        [422, 'ORDER_EXAM_INVALID'],
      ]);
    });

    it('[RN-ORD-04] grava o evento OrderRequested na mesma transação', async () => {
      const c = await cenario();

      const pedido = await criado(c);

      const { rows } = await db.owner.query(
        `SELECT type, aggregate, payload FROM domain_events
          WHERE tenant_id = $1 AND aggregate_id = $2`,
        [c.tenant, pedido.id],
      );
      expect(rows).toEqual([
        {
          type: 'OrderRequested',
          aggregate: 'exam_order',
          payload: { orderId: pedido.id, processingLabUnitId: c.unidade },
        },
      ]);
    });

    it('quem só tem order.create numa unidade não abre pedido para outra', async () => {
      const c = await cenario();
      const token = await sessao(c.tenant, CRIAR, {
        scope_type: 'LAB_UNIT',
        lab_unit_id: c.outraUnidade,
      });

      const resposta = await api(token).post('/orders', corpo(c));

      expect(resposta.status).toBe(403);
    });
  });

  describe('leitura', () => {
    it('lista os pedidos e filtra por situação; escopo de unidade exige filtrar pela unidade', async () => {
      const c = await cenario();
      const pedido = await criado(c);
      const daUnidade = await sessao(c.tenant, ['order.read'], {
        scope_type: 'LAB_UNIT',
        lab_unit_id: c.unidade,
      });
      const deOutra = await sessao(c.tenant, ['order.read'], {
        scope_type: 'LAB_UNIT',
        lab_unit_id: c.outraUnidade,
      });

      const filtrada = await api(daUnidade).get(`/orders?labUnitId=${c.unidade}&status=SOLICITADO`);
      const semFiltro = await api(daUnidade).get('/orders');
      const alheia = await api(deOutra).get(`/orders/${pedido.id}`);

      expect((filtrada.body as Page<OrderView>).items.map((o) => o.id)).toEqual([pedido.id]);
      expect(semFiltro.status).toBe(403);
      expect(alheia.status).toBe(403);
    });

    it('pedido de outro laboratório responde 404', async () => {
      const c = await cenario();
      const pedido = await criado(c);
      const outro = await f.tenant();
      const token = await sessao(outro, ['order.read']);

      const resposta = await api(token).get(`/orders/${pedido.id}`);

      expect(resposta.status).toBe(404);
    });
  });

  describe('[RN-ORD-05] validação', () => {
    it('SOLICITADO → AGUARDANDO_COLETA com order.validate, evento e guia de requisição', async () => {
      const c = await cenario();
      const pedido = await criado(c);
      const token = await sessao(c.tenant, ['order.validate', 'order.read']);

      const antes = await api(token).get(`/orders/${pedido.id}/requisition.pdf`);
      const resposta = await api(token).post(`/orders/${pedido.id}/validate`);
      const guia = await api(token).get(`/orders/${pedido.id}/requisition.pdf`).buffer(true);
      const denovo = await api(token).post(`/orders/${pedido.id}/validate`);

      expect(antes.status).toBe(409);
      expect(antes.body).toMatchObject({ code: 'REQUISITION_NOT_AVAILABLE' });
      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ status: 'AGUARDANDO_COLETA' });
      expect((resposta.body as OrderView).validatedAt).not.toBeNull();
      expect(guia.status).toBe(200);
      expect(guia.headers['content-type']).toBe('application/pdf');
      expect((guia.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      expect(denovo.status).toBe(409);
      expect(denovo.body).toMatchObject({ code: 'INVALID_TRANSITION' });
      const { rows } = await db.owner.query(
        `SELECT type FROM domain_events WHERE aggregate_id = $1 ORDER BY occurred_at, id`,
        [pedido.id],
      );
      expect(rows.map((r: { type: string }) => r.type)).toEqual([
        'OrderRequested',
        'OrderValidated',
      ]);
    });

    it('sem order.validate dá 403', async () => {
      const c = await cenario();
      const pedido = await criado(c);
      const token = await sessao(c.tenant, ['order.read']);

      const resposta = await api(token).post(`/orders/${pedido.id}/validate`);

      expect(resposta.status).toBe(403);
    });
  });

  describe('[RN-ORD-08] cancelamento pelo laboratório antes do recebimento', () => {
    it('cancela o pedido e todos os itens, com motivo auditado', async () => {
      const c = await cenario();
      const pedido = await criado(c);
      const token = await sessao(c.tenant, ['order.cancel', 'order.read']);

      const resposta = await api(token).post(`/orders/${pedido.id}/cancel`, { reason: MOTIVO });

      expect(resposta.status).toBe(200);
      const cancelado = resposta.body as OrderView;
      expect(cancelado).toMatchObject({ status: 'CANCELADO', cancelReason: MOTIVO });
      expect(cancelado.items.map((i) => [i.status, i.cancelReason])).toEqual([
        ['CANCELADO', MOTIVO],
        ['CANCELADO', MOTIVO],
      ]);
      const { rows } = await db.owner.query(
        `SELECT action, reason FROM audit_logs WHERE entity_id = $1 AND action = 'CANCEL'`,
        [pedido.id],
      );
      expect(rows).toEqual([{ action: 'CANCEL', reason: MOTIVO }]);
    });

    it('sem motivo dá 400; pedido cancelado não cancela de novo', async () => {
      const c = await cenario();
      const pedido = await criado(c);
      const token = await sessao(c.tenant, ['order.cancel']);

      const semMotivo = await api(token).post(`/orders/${pedido.id}/cancel`, { reason: ' ' });
      await api(token).post(`/orders/${pedido.id}/cancel`, { reason: MOTIVO });
      const denovo = await api(token).post(`/orders/${pedido.id}/cancel`, { reason: MOTIVO });

      expect(semMotivo.status).toBe(400);
      expect(denovo.status).toBe(409);
      expect(denovo.body).toMatchObject({ code: 'INVALID_TRANSITION' });
    });

    it('pedido cancelado não emite guia', async () => {
      const c = await cenario();
      const pedido = await criado(c);
      const token = await sessao(c.tenant, ['order.validate', 'order.cancel', 'order.read']);
      await api(token).post(`/orders/${pedido.id}/validate`);
      await api(token).post(`/orders/${pedido.id}/cancel`, { reason: MOTIVO });

      const guia = await api(token).get(`/orders/${pedido.id}/requisition.pdf`);

      expect(guia.status).toBe(409);
    });
  });
});
