import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { expectDbError } from '../support/db/errors.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

describe('faixas de referência e preços com vigência', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let tenant: string;
  let usuario: string;
  let caes: string;
  let analito: string;

  beforeAll(async () => {
    db = await createTestDatabase();
    f = new DbFixtures(db.owner);
    tenant = await f.tenant();
    usuario = await f.user();
    caes = await f.species(tenant, { common_name: 'Cão' });
  });

  beforeEach(async () => {
    analito = await f.analyte(tenant);
  });

  afterAll(async () => {
    await db.drop();
  });

  describe('[RN-RANGE-01] sem sobreposição', () => {
    it('recusa duas faixas vigentes com idades sobrepostas para o mesmo analito, espécie e sexo', async () => {
      await f.referenceRange(tenant, analito, caes, usuario, {
        min_age_months: 0,
        max_age_months: 12,
      });

      await expectDbError(
        f.referenceRange(tenant, analito, caes, usuario, { min_age_months: 6, max_age_months: 24 }),
        { code: '23P01', constraint: 'reference_ranges_no_overlap' },
      );
    });

    it('recusa faixa sem limite de idade sobrepondo uma faixa com limite', async () => {
      await f.referenceRange(tenant, analito, caes, usuario, { min_age_months: 12 });

      await expectDbError(f.referenceRange(tenant, analito, caes, usuario), {
        code: '23P01',
        constraint: 'reference_ranges_no_overlap',
      });
    });

    it('aceita faixas adjacentes [0,12) e [12,∞)', async () => {
      await f.referenceRange(tenant, analito, caes, usuario, {
        min_age_months: 0,
        max_age_months: 12,
      });

      await expect(
        f.referenceRange(tenant, analito, caes, usuario, { min_age_months: 12 }),
      ).resolves.toBeTypeOf('string');
    });

    it('aceita a mesma idade para sexos diferentes (M e ANY coexistem; a prioridade é da aplicação)', async () => {
      await f.referenceRange(tenant, analito, caes, usuario, { sex: 'ANY' });

      await expect(
        f.referenceRange(tenant, analito, caes, usuario, { sex: 'M' }),
      ).resolves.toBeTypeOf('string');
    });

    it('aceita a mesma idade em espécies diferentes', async () => {
      const gatos = await f.species(tenant);
      await f.referenceRange(tenant, analito, caes, usuario);

      await expect(f.referenceRange(tenant, analito, gatos, usuario)).resolves.toBeTypeOf('string');
    });

    it('aceita sobreposição de idade quando as vigências não se sobrepõem', async () => {
      await f.referenceRange(tenant, analito, caes, usuario, {
        valid_from: '2026-01-01T00:00:00Z',
        valid_to: '2026-06-01T00:00:00Z',
      });

      await expect(
        f.referenceRange(tenant, analito, caes, usuario, { valid_from: '2026-06-01T00:00:00Z' }),
      ).resolves.toBeTypeOf('string');
    });
  });

  describe('[RN-RANGE-02] coerência dos limites', () => {
    it.each([
      ['critical_min maior que optimal_min', { critical_min: '6.0' }],
      ['optimal_min maior que optimal_max', { optimal_min: '9.0' }],
      ['optimal_max maior que critical_max', { optimal_max: '11.0' }],
      ['idade mínima maior ou igual à máxima', { min_age_months: 12, max_age_months: 12 }],
      ['idade negativa', { min_age_months: -1 }],
      ['sexo inválido', { sex: 'X' }],
    ])('recusa %s', async (_caso, valores) => {
      await expectDbError(f.referenceRange(tenant, analito, caes, usuario, valores), {
        code: '23514',
      });
    });

    it('aceita faixa só com texto de referência (sem limites numéricos)', async () => {
      await expect(
        f.referenceRange(tenant, analito, caes, usuario, {
          optimal_min: null,
          optimal_max: null,
          critical_min: null,
          critical_max: null,
          reference_text: 'Negativo',
        }),
      ).resolves.toBeTypeOf('string');
    });
  });

  describe('[RN-RANGE-10] vigência imutável', () => {
    it('permite encerrar a vigência de uma faixa aberta', async () => {
      const faixa = await f.referenceRange(tenant, analito, caes, usuario);

      const r = await db.owner.query(
        "UPDATE reference_ranges SET valid_to = now() + interval '1 second' WHERE tenant_id = $1 AND id = $2",
        [tenant, faixa],
      );

      expect(r.rowCount).toBe(1);
    });

    it('recusa alterar qualquer outro campo da faixa', async () => {
      const faixa = await f.referenceRange(tenant, analito, caes, usuario);

      await expectDbError(
        db.owner.query(
          "UPDATE reference_ranges SET optimal_max = '9.0' WHERE tenant_id = $1 AND id = $2",
          [tenant, faixa],
        ),
        { code: 'P0001', message: /IMMUTABLE/ },
      );
    });

    it('recusa alterar a vigência de uma faixa já encerrada', async () => {
      const faixa = await f.referenceRange(tenant, analito, caes, usuario, {
        valid_from: '2026-01-01T00:00:00Z',
        valid_to: '2026-02-01T00:00:00Z',
      });

      await expectDbError(
        db.owner.query(
          'UPDATE reference_ranges SET valid_to = now() WHERE tenant_id = $1 AND id = $2',
          [tenant, faixa],
        ),
        { code: 'P0001', message: /IMMUTABLE/ },
      );
    });

    it('recusa apagar faixa', async () => {
      const faixa = await f.referenceRange(tenant, analito, caes, usuario);

      await expectDbError(
        db.owner.query('DELETE FROM reference_ranges WHERE tenant_id = $1 AND id = $2', [
          tenant,
          faixa,
        ]),
        { code: 'P0001', message: /IMMUTABLE/ },
      );
    });
  });

  describe('preços com vigência', () => {
    it('recusa dois preços vigentes sobrepostos para o mesmo exame na mesma tabela', async () => {
      const tabela = await f.priceTable(tenant);
      const exame = await f.exam(tenant);
      await f.priceTableItem(tenant, tabela, exame);

      await expectDbError(f.priceTableItem(tenant, tabela, exame, { price: '50.00' }), {
        code: '23P01',
        constraint: 'price_table_items_no_overlap',
      });
    });

    it('recusa alterar o valor de um preço (só a vigência pode ser encerrada)', async () => {
      const tabela = await f.priceTable(tenant);
      const exame = await f.exam(tenant);
      const preco = await f.priceTableItem(tenant, tabela, exame);

      await expectDbError(
        db.owner.query(
          "UPDATE price_table_items SET price = '1.00' WHERE tenant_id = $1 AND id = $2",
          [tenant, preco],
        ),
        { code: 'P0001', message: /IMMUTABLE/ },
      );
    });

    it('recusa preço negativo', async () => {
      const tabela = await f.priceTable(tenant);
      const exame = await f.exam(tenant);

      await expectDbError(f.priceTableItem(tenant, tabela, exame, { price: '-1.00' }), {
        code: '23514',
      });
    });

    it('permite no máximo uma tabela padrão por tenant', async () => {
      await f.priceTable(tenant, { is_default: true });

      await expectDbError(f.priceTable(tenant, { is_default: true }), {
        code: '23505',
        constraint: 'price_tables_one_default_per_tenant',
      });
    });
  });
});
