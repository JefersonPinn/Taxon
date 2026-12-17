import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectDbError } from '../support/db/errors.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

describe('colunas da bancada: analito obrigatório, revisão e idade estimada', () => {
  let db: TestDatabase;
  let f: DbFixtures;

  beforeAll(async () => {
    db = await createTestDatabase();
    f = new DbFixtures(db.owner);
  });

  afterAll(async () => {
    await db.drop();
  });

  it('analito do exame é obrigatório por padrão e pode ser opcional', async () => {
    const c = await f.orderScenario();
    const opcional = await f.analyte(c.tenant);

    await db.owner.query(
      'INSERT INTO exam_analytes (tenant_id, exam_id, analyte_id, display_order) VALUES ($1, $2, $3, 1)',
      [c.tenant, c.exam, c.analyte],
    );
    await db.owner.query(
      `INSERT INTO exam_analytes (tenant_id, exam_id, analyte_id, display_order, is_required)
       VALUES ($1, $2, $3, 2, false)`,
      [c.tenant, c.exam, opcional],
    );

    const { rows } = await db.owner.query<{ is_required: boolean }>(
      'SELECT is_required FROM exam_analytes WHERE exam_id = $1 ORDER BY display_order',
      [c.exam],
    );
    expect(rows.map((r) => r.is_required)).toEqual([true, false]);
  });

  it('o item guarda quem revisou e quando, com revisor existente', async () => {
    const c = await f.orderScenario();
    const revisor = await f.user();

    await db.owner.query(
      'UPDATE exam_order_items SET reviewed_by = $2, reviewed_at = now() WHERE id = $1',
      [c.item, revisor],
    );

    const { rows } = await db.owner.query<{ reviewed_by: string; reviewed: boolean }>(
      'SELECT reviewed_by, reviewed_at IS NOT NULL AS reviewed FROM exam_order_items WHERE id = $1',
      [c.item],
    );
    expect(rows).toEqual([{ reviewed_by: revisor, reviewed: true }]);
    await expectDbError(
      db.owner.query('UPDATE exam_order_items SET reviewed_by = $2 WHERE id = $1', [
        c.item,
        uuidv7(),
      ]),
      { code: '23503' },
    );
  });

  it('[RN-PAT-03] o resultado congela se a idade é estimada, falso por padrão', async () => {
    const c = await f.orderScenario();
    const padrao = await f.examResult(c.tenant, c.item, c.analyte, c.user);
    const estimado = await f.examResult(c.tenant, c.item, await f.analyte(c.tenant), c.user, {
      patient_age_is_estimated_snapshot: true,
    });

    const { rows } = await db.owner.query<{ id: string; e: boolean }>(
      'SELECT id, patient_age_is_estimated_snapshot AS e FROM exam_results WHERE id = ANY($1)',
      [[padrao, estimado]],
    );
    expect(Object.fromEntries(rows.map((r) => [r.id, r.e]))).toEqual({
      [padrao]: false,
      [estimado]: true,
    });
  });
});
