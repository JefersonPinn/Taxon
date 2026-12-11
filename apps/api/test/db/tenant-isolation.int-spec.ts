import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectDbError } from '../support/db/errors.js';
import { DbFixtures } from '../support/db/fixtures.js';
import {
  asAppInTenant,
  createTestDatabase,
  type TestDatabase,
} from '../support/db/test-database.js';

describe('isolamento entre tenants no banco', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let tenantA: string;
  let tenantB: string;
  let clinicaA: string;
  let clinicaB: string;

  beforeAll(async () => {
    db = await createTestDatabase();
    f = new DbFixtures(db.owner);
    tenantA = await f.tenant();
    tenantB = await f.tenant();
    clinicaA = await f.clinic(tenantA);
    clinicaB = await f.clinic(tenantB);
  });

  afterAll(async () => {
    await db.drop();
  });

  describe('[RN-TEN-02] chaves estrangeiras compostas', () => {
    it('recusa paciente do tenant A apontando para clínica do tenant B', async () => {
      const especieA = await f.species(tenantA);

      await expectDbError(f.patient(tenantA, clinicaB, especieA), { code: '23503' });
    });

    it('recusa filial do tenant A ligada a clínica do tenant B', async () => {
      await expectDbError(f.branch(tenantA, clinicaB), { code: '23503' });
    });

    it('[RN-PAT-01] recusa pedido cujo paciente pertence a outra clínica do mesmo tenant', async () => {
      const cenario = await f.orderScenario(tenantA);
      const outraClinica = await f.clinic(tenantA);
      const pacienteDeOutraClinica = await f.patient(tenantA, outraClinica, cenario.species);

      await expectDbError(
        db.owner.query('UPDATE exam_orders SET patient_id = $1 WHERE tenant_id = $2 AND id = $3', [
          pacienteDeOutraClinica,
          tenantA,
          cenario.order,
        ]),
        { code: '23503' },
      );
    });

    it('recusa pedido cuja filial pertence a outra clínica', async () => {
      const cenario = await f.orderScenario(tenantA);
      const outraClinica = await f.clinic(tenantA);
      const filialDeOutraClinica = await f.branch(tenantA, outraClinica);

      await expectDbError(
        db.owner.query(
          'UPDATE exam_orders SET clinic_branch_id = $1 WHERE tenant_id = $2 AND id = $3',
          [filialDeOutraClinica, tenantA, cenario.order],
        ),
        { code: '23503' },
      );
    });

    it('recusa paciente cujo tutor pertence a outra clínica', async () => {
      const especie = await f.species(tenantA);
      const outraClinica = await f.clinic(tenantA);
      const tutorDeOutraClinica = await f.tutor(tenantA, outraClinica);

      await expectDbError(
        f.patient(tenantA, clinicaA, especie, { tutor_id: tutorDeOutraClinica }),
        {
          code: '23503',
        },
      );
    });
  });

  describe('[RN-TEN-03] row-level security para o papel da aplicação', () => {
    it('com app.tenant_id = A, enxerga somente as linhas de A', async () => {
      const ids = await asAppInTenant(db.owner, tenantA, async (c) =>
        (await c.query<{ id: string }>('SELECT id FROM clinics')).rows.map((r) => r.id),
      );

      expect(ids).toContain(clinicaA);
      expect(ids).not.toContain(clinicaB);
    });

    it('sem app.tenant_id, não enxerga nenhuma linha', async () => {
      const total = await asAppInTenant(db.owner, null, async (c) =>
        Number((await c.query<{ n: string }>('SELECT count(*) AS n FROM clinics')).rows[0]?.n),
      );

      expect(total).toBe(0);
    });

    it('com app.tenant_id vazio (já resetado na sessão), não enxerga nenhuma linha', async () => {
      const total = await asAppInTenant(db.owner, '', async (c) =>
        Number((await c.query<{ n: string }>('SELECT count(*) AS n FROM clinics')).rows[0]?.n),
      ).catch(() => 'erro');

      expect(total).toBe(0);
    });

    it('não permite inserir linha de outro tenant', async () => {
      await expectDbError(
        asAppInTenant(db.owner, tenantA, (c) =>
          c.query(
            'INSERT INTO clinics (tenant_id, id, legal_name, trade_name) VALUES ($1, $2, $3, $3)',
            [tenantB, uuidv7(), 'Invasora'],
          ),
        ),
        { code: '42501' },
      );
    });

    it('não altera linhas de outro tenant (atualização afeta zero linhas)', async () => {
      const alteradas = await asAppInTenant(
        db.owner,
        tenantA,
        async (c) =>
          (await c.query("UPDATE clinics SET trade_name = 'Alterada' WHERE id = $1", [clinicaB]))
            .rowCount,
      );

      expect(alteradas).toBe(0);
    });

    it('não permite mover uma linha para outro tenant', async () => {
      await expectDbError(
        asAppInTenant(db.owner, tenantA, (c) =>
          c.query('UPDATE clinics SET tenant_id = $1 WHERE id = $2', [tenantB, clinicaA]),
        ),
        { code: '42501' },
      );
    });
  });
});
