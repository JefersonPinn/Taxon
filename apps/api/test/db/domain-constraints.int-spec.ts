import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectDbError } from '../support/db/errors.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

describe('constraints e imutabilidade do domínio', () => {
  let db: TestDatabase;
  let f: DbFixtures;

  beforeAll(async () => {
    db = await createTestDatabase();
    f = new DbFixtures(db.owner);
  });

  afterAll(async () => {
    await db.drop();
  });

  describe('[RN-RES-03] resultado travado após assinatura', () => {
    it('permite corrigir resultado ainda não travado', async () => {
      const c = await f.orderScenario();
      const resultado = await f.examResult(c.tenant, c.item, c.analyte, c.user);

      const r = await db.owner.query(
        "UPDATE exam_results SET value_raw = '7.2', value_numeric = '7.2' WHERE tenant_id = $1 AND id = $2",
        [c.tenant, resultado],
      );

      expect(r.rowCount).toBe(1);
    });

    it('permite travar o resultado', async () => {
      const c = await f.orderScenario();
      const resultado = await f.examResult(c.tenant, c.item, c.analyte, c.user);

      const r = await db.owner.query(
        'UPDATE exam_results SET is_locked = true WHERE tenant_id = $1 AND id = $2',
        [c.tenant, resultado],
      );

      expect(r.rowCount).toBe(1);
    });

    it('recusa alterar ou destravar resultado travado', async () => {
      const c = await f.orderScenario();
      const resultado = await f.examResult(c.tenant, c.item, c.analyte, c.user, {
        is_locked: true,
      });

      await expectDbError(
        db.owner.query("UPDATE exam_results SET value_raw = '9' WHERE tenant_id = $1 AND id = $2", [
          c.tenant,
          resultado,
        ]),
        { code: 'P0001', message: /RESULT_LOCKED/ },
      );
      await expectDbError(
        db.owner.query(
          'UPDATE exam_results SET is_locked = false WHERE tenant_id = $1 AND id = $2',
          [c.tenant, resultado],
        ),
        { code: 'P0001', message: /RESULT_LOCKED/ },
      );
    });

    it('recusa apagar resultado travado', async () => {
      const c = await f.orderScenario();
      const resultado = await f.examResult(c.tenant, c.item, c.analyte, c.user, {
        is_locked: true,
      });

      await expectDbError(
        db.owner.query('DELETE FROM exam_results WHERE tenant_id = $1 AND id = $2', [
          c.tenant,
          resultado,
        ]),
        { code: 'P0001', message: /RESULT_LOCKED/ },
      );
    });

    it('recusa duas linhas para o mesmo analito, item e revisão', async () => {
      const c = await f.orderScenario();
      await f.examResult(c.tenant, c.item, c.analyte, c.user);

      await expectDbError(f.examResult(c.tenant, c.item, c.analyte, c.user), { code: '23505' });
    });

    it('recusa status de faixa fora da enumeração', async () => {
      const c = await f.orderScenario();

      await expectDbError(
        f.examResult(c.tenant, c.item, c.analyte, c.user, { range_status: 'NORMAL' }),
        {
          code: '23514',
        },
      );
    });
  });

  describe('faturamento', () => {
    it('[RN-BIL-03] recusa o mesmo item de pedido em dois lotes', async () => {
      const c = await f.orderScenario();
      const lote1 = await f.billingBatch(c.tenant, c.clinic);
      const lote2 = await f.billingBatch(c.tenant, c.clinic);
      await f.billingBatchItem(c.tenant, lote1, c.item);

      await expectDbError(f.billingBatchItem(c.tenant, lote2, c.item), {
        code: '23505',
        constraint: 'billing_batch_items_one_batch_per_item',
      });
    });

    it('[RN-BIL-04] permite remover item de lote em rascunho', async () => {
      const c = await f.orderScenario();
      const lote = await f.billingBatch(c.tenant, c.clinic);
      const item = await f.billingBatchItem(c.tenant, lote, c.item);

      const r = await db.owner.query(
        'DELETE FROM billing_batch_items WHERE tenant_id = $1 AND id = $2',
        [c.tenant, item],
      );

      expect(r.rowCount).toBe(1);
    });

    describe('[RN-BIL-04] lote fechado é imutável', () => {
      const fechar = async (tenant: string, lote: string, usuario: string) =>
        db.owner.query(
          `UPDATE billing_batches
              SET status = 'CLOSED', closed_by = $3, closed_at = now(),
                  billed_party_snapshot = '{"razao_social":"Clínica"}'
            WHERE tenant_id = $1 AND id = $2`,
          [tenant, lote, usuario],
        );

      it('recusa alterar lote fechado', async () => {
        const c = await f.orderScenario();
        const lote = await f.billingBatch(c.tenant, c.clinic);
        await fechar(c.tenant, lote, c.user);

        await expectDbError(
          db.owner.query(
            "UPDATE billing_batches SET total = '1.00' WHERE tenant_id = $1 AND id = $2",
            [c.tenant, lote],
          ),
          { code: 'P0001', message: /BATCH_CLOSED/ },
        );
      });

      it('recusa incluir, alterar ou remover itens de lote fechado', async () => {
        const c = await f.orderScenario();
        const outro = await f.orderScenario(c.tenant);
        const lote = await f.billingBatch(c.tenant, c.clinic);
        const item = await f.billingBatchItem(c.tenant, lote, c.item);
        await fechar(c.tenant, lote, c.user);

        await expectDbError(f.billingBatchItem(c.tenant, lote, outro.item), {
          code: 'P0001',
          message: /BATCH_CLOSED/,
        });
        await expectDbError(
          db.owner.query(
            "UPDATE billing_batch_items SET amount_snapshot = '1.00' WHERE tenant_id = $1 AND id = $2",
            [c.tenant, item],
          ),
          { code: 'P0001', message: /BATCH_CLOSED/ },
        );
        await expectDbError(
          db.owner.query('DELETE FROM billing_batch_items WHERE tenant_id = $1 AND id = $2', [
            c.tenant,
            item,
          ]),
          { code: 'P0001', message: /BATCH_CLOSED/ },
        );
      });

      it('recusa fechar lote sem o snapshot do faturado e sem responsável', async () => {
        const c = await f.orderScenario();
        const lote = await f.billingBatch(c.tenant, c.clinic);

        await expectDbError(
          db.owner.query(
            "UPDATE billing_batches SET status = 'CLOSED' WHERE tenant_id = $1 AND id = $2",
            [c.tenant, lote],
          ),
          { code: '23514' },
        );
      });
    });
  });

  describe('[RN-REP-07] versionamento de laudo', () => {
    it('recusa versão 1 com motivo de retificação', async () => {
      const c = await f.orderScenario();

      await expectDbError(
        f.labReport(c.tenant, c.item, c.user, {
          amendment_reason: 'Motivo qualquer de retificação',
        }),
        { code: '23514' },
      );
    });

    it('recusa versão 2 sem motivo de retificação', async () => {
      const c = await f.orderScenario();
      const v1 = await f.labReport(c.tenant, c.item, c.user);

      await expectDbError(
        f.labReport(c.tenant, c.item, c.user, { version_number: 2, supersedes_report_id: v1 }),
        { code: '23514' },
      );
    });

    it('recusa motivo de retificação com menos de 15 caracteres', async () => {
      const c = await f.orderScenario();
      const v1 = await f.labReport(c.tenant, c.item, c.user);

      await expectDbError(
        f.labReport(c.tenant, c.item, c.user, {
          version_number: 2,
          supersedes_report_id: v1,
          amendment_reason: 'curto',
        }),
        { code: '23514' },
      );
    });

    it('aceita versão 2 com motivo e referência à versão substituída', async () => {
      const c = await f.orderScenario();
      const v1 = await f.labReport(c.tenant, c.item, c.user);

      await expect(
        f.labReport(c.tenant, c.item, c.user, {
          version_number: 2,
          supersedes_report_id: v1,
          amendment_reason: 'Correção do valor de ALT digitado incorretamente',
        }),
      ).resolves.toBeTypeOf('string');
    });

    it('recusa duas versões com o mesmo número para o mesmo item', async () => {
      const c = await f.orderScenario();
      await f.labReport(c.tenant, c.item, c.user);

      await expectDbError(f.labReport(c.tenant, c.item, c.user), { code: '23505' });
    });
  });

  describe('escopo de atribuição de perfil', () => {
    const atribuir = async (valores: Record<string, unknown>) => {
      const tenant = await f.tenant();
      const usuario = await f.user();
      const membership = uuidv7();
      const perfil = uuidv7();
      await db.owner.query(
        "INSERT INTO memberships (tenant_id, id, user_id, member_type) VALUES ($1, $2, $3, 'LAB')",
        [tenant, membership, usuario],
      );
      await db.owner.query(
        "INSERT INTO access_profiles (tenant_id, id, name, audience) VALUES ($1, $2, 'Perfil', 'LAB')",
        [tenant, perfil],
      );
      const unidade = await f.labUnit(tenant);
      const row = {
        tenant_id: tenant,
        id: uuidv7(),
        membership_id: membership,
        profile_id: perfil,
        ...Object.fromEntries(
          Object.entries(valores).map(([k, v]) => [k, v === 'UNIDADE' ? unidade : v]),
        ),
      };
      const cols = Object.keys(row);
      return db.owner.query(
        `INSERT INTO membership_profiles (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
        Object.values(row),
      );
    };

    it('aceita escopo TENANT sem colunas de escopo', async () => {
      await expect(atribuir({ scope_type: 'TENANT' })).resolves.toBeDefined();
    });

    it('aceita escopo LAB_UNIT com a unidade preenchida', async () => {
      await expect(
        atribuir({ scope_type: 'LAB_UNIT', lab_unit_id: 'UNIDADE' }),
      ).resolves.toBeDefined();
    });

    it('recusa escopo LAB_UNIT sem unidade', async () => {
      await expectDbError(atribuir({ scope_type: 'LAB_UNIT' }), { code: '23514' });
    });

    it('recusa escopo TENANT com unidade preenchida', async () => {
      await expectDbError(atribuir({ scope_type: 'TENANT', lab_unit_id: 'UNIDADE' }), {
        code: '23514',
      });
    });
  });

  describe('enumerações e regras de status', () => {
    it('recusa status de pedido fora da enumeração', async () => {
      const c = await f.orderScenario();

      await expectDbError(
        db.owner.query(
          "UPDATE exam_orders SET status = 'ABERTO' WHERE tenant_id = $1 AND id = $2",
          [c.tenant, c.order],
        ),
        { code: '23514' },
      );
    });

    it('[RN-AUD-07] recusa pedido cancelado sem motivo', async () => {
      const c = await f.orderScenario();

      await expectDbError(
        db.owner.query(
          "UPDATE exam_orders SET status = 'CANCELADO' WHERE tenant_id = $1 AND id = $2",
          [c.tenant, c.order],
        ),
        { code: '23514' },
      );
    });

    it('[RN-AUD-07] recusa item cancelado sem motivo', async () => {
      const c = await f.orderScenario();

      await expectDbError(
        db.owner.query(
          "UPDATE exam_order_items SET status = 'CANCELADO' WHERE tenant_id = $1 AND id = $2",
          [c.tenant, c.item],
        ),
        { code: '23514' },
      );
    });

    it('[RN-SMP-07] recusa coleta posterior ao recebimento', async () => {
      const c = await f.orderScenario();
      const tipo = await f.sampleType(c.tenant);

      await expectDbError(
        db.owner.query(
          `INSERT INTO samples (tenant_id, id, order_id, sample_type_id, sample_code, qr_payload,
                                collected_at, received_at, received_by, current_lab_unit_id)
           VALUES ($1, $2, $3, $4, 'U1-261210-0001', $5, now() + interval '1 hour', now(), $6, $7)`,
          [c.tenant, uuidv7(), c.order, tipo, `TX1.${uuidv7()}`, c.user, c.unit],
        ),
        { code: '23514' },
      );
    });

    it('recusa preço de item negativo', async () => {
      const c = await f.orderScenario();

      await expectDbError(
        db.owner.query(
          "UPDATE exam_order_items SET unit_price_snapshot = '-0.01' WHERE tenant_id = $1 AND id = $2",
          [c.tenant, c.item],
        ),
        { code: '23514' },
      );
    });

    it('[RN-IDN-01] recusa e-mail de usuário repetido ignorando maiúsculas', async () => {
      await f.user({ email: 'Vet@Clinica.com' });

      await expectDbError(f.user({ email: 'vet@clinica.com' }), { code: '23505' });
    });

    it('[RN-CAT-01] recusa espécie repetida no tenant ignorando maiúsculas, mas aceita em outro tenant', async () => {
      const t1 = await f.tenant();
      const t2 = await f.tenant();
      await f.species(t1, { common_name: 'Grilo' });

      await expectDbError(f.species(t1, { common_name: 'grilo' }), { code: '23505' });
      await expect(f.species(t2, { common_name: 'Grilo' })).resolves.toBeTypeOf('string');
    });

    it('recusa analito calculado sem fórmula', async () => {
      const tenant = await f.tenant();

      await expectDbError(f.analyte(tenant, { result_type: 'CALCULATED' }), { code: '23514' });
    });

    it('recusa analito qualitativo sem opções', async () => {
      const tenant = await f.tenant();

      await expectDbError(f.analyte(tenant, { result_type: 'QUALITATIVE' }), { code: '23514' });
    });
  });
});
