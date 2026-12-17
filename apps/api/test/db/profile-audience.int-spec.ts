import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { expectDbError } from '../support/db/errors.js';
import { DbFixtures } from '../support/db/fixtures.js';
import {
  asAppInTenant,
  createTestDatabase,
  type TestDatabase,
} from '../support/db/test-database.js';

const MISMATCH = { code: 'P0001', message: /^PROFILE_AUDIENCE_MISMATCH/ };

describe('[RN-PRM-05] audiência de perfil no banco', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let tenant: string;

  beforeAll(async () => {
    db = await createTestDatabase();
    await syncPermissions(db.owner);
    f = new DbFixtures(db.owner);
    tenant = await f.tenant();
  });

  afterAll(async () => {
    await db.drop();
  });

  describe('permissões do perfil', () => {
    it('aceita permissão da mesma audiência', async () => {
      const perfil = await f.accessProfile(tenant, 'CLINIC');

      await expect(f.grantPermission(tenant, perfil, 'clinic.order.read')).resolves.toBeUndefined();
    });

    it('recusa permissão LAB em perfil CLINIC', async () => {
      const perfil = await f.accessProfile(tenant, 'CLINIC');

      await expectDbError(f.grantPermission(tenant, perfil, 'order.read'), MISMATCH);
    });

    it('recusa permissão CLINIC em perfil LAB', async () => {
      const perfil = await f.accessProfile(tenant, 'LAB');

      await expectDbError(f.grantPermission(tenant, perfil, 'clinic.report.read'), MISMATCH);
    });
  });

  describe('escopo da atribuição', () => {
    it('aceita escopo de filial em perfil CLINIC', async () => {
      const clinica = await f.clinic(tenant);
      const filial = await f.branch(tenant, clinica);
      const perfil = await f.accessProfile(tenant, 'CLINIC');
      const vinculo = await f.membership(tenant, 'CLINIC');

      await expect(
        f.assignProfile(tenant, vinculo, perfil, {
          scope_type: 'CLINIC_BRANCH',
          clinic_branch_id: filial,
        }),
      ).resolves.toBeDefined();
    });

    it('recusa escopo LAB_UNIT em perfil CLINIC', async () => {
      const unidade = await f.labUnit(tenant);
      const perfil = await f.accessProfile(tenant, 'CLINIC');
      const vinculo = await f.membership(tenant, 'CLINIC');

      await expectDbError(
        f.assignProfile(tenant, vinculo, perfil, { scope_type: 'LAB_UNIT', lab_unit_id: unidade }),
        MISMATCH,
      );
    });

    it('recusa escopo TENANT em perfil CLINIC', async () => {
      const perfil = await f.accessProfile(tenant, 'CLINIC');
      const vinculo = await f.membership(tenant, 'CLINIC');

      await expectDbError(
        f.assignProfile(tenant, vinculo, perfil, { scope_type: 'TENANT' }),
        MISMATCH,
      );
    });

    it('recusa escopo de clínica em perfil LAB', async () => {
      const clinica = await f.clinic(tenant);
      const perfil = await f.accessProfile(tenant, 'LAB');
      const vinculo = await f.membership(tenant);

      await expectDbError(
        f.assignProfile(tenant, vinculo, perfil, { scope_type: 'CLINIC', clinic_id: clinica }),
        MISMATCH,
      );
    });
  });

  describe('tipo do vínculo', () => {
    it('recusa perfil LAB em vínculo de clínica', async () => {
      const perfil = await f.accessProfile(tenant, 'LAB');
      const vinculo = await f.membership(tenant, 'CLINIC');

      await expectDbError(
        f.assignProfile(tenant, vinculo, perfil, { scope_type: 'TENANT' }),
        MISMATCH,
      );
    });

    it('recusa perfil CLINIC em vínculo do laboratório', async () => {
      const clinica = await f.clinic(tenant);
      const perfil = await f.accessProfile(tenant, 'CLINIC');
      const vinculo = await f.membership(tenant, 'LAB');

      await expectDbError(
        f.assignProfile(tenant, vinculo, perfil, { scope_type: 'CLINIC', clinic_id: clinica }),
        MISMATCH,
      );
    });

    it('recusa mudar o tipo de um vínculo que já tem perfil', async () => {
      const perfil = await f.accessProfile(tenant, 'LAB');
      const vinculo = await f.membership(tenant, 'LAB');
      await f.assignProfile(tenant, vinculo, perfil, { scope_type: 'TENANT' });

      await expectDbError(
        db.owner.query("UPDATE memberships SET member_type = 'CLINIC' WHERE id = $1", [vinculo]),
        MISMATCH,
      );
    });

    it('permite mudar o tipo de um vínculo ainda sem perfil', async () => {
      const vinculo = await f.membership(tenant, 'LAB');

      const { rowCount } = await db.owner.query(
        "UPDATE memberships SET member_type = 'CLINIC' WHERE id = $1",
        [vinculo],
      );
      expect(rowCount).toBe(1);
    });
  });

  describe('como papel da aplicação (com RLS)', () => {
    it('aceita permissão e atribuição compatíveis', async () => {
      const perfil = await f.accessProfile(tenant, 'LAB');
      const vinculo = await f.membership(tenant);

      await asAppInTenant(db.owner, tenant, async (app) => {
        const app_f = new DbFixtures(app);
        await app_f.grantPermission(tenant, perfil, 'order.read');
        await app_f.assignProfile(tenant, vinculo, perfil, { scope_type: 'TENANT' });
      });

      const { rows } = await db.owner.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM membership_profiles WHERE profile_id = $1',
        [perfil],
      );
      expect(rows[0]?.n).toBe(1);
    });

    it('recusa permissão incompatível', async () => {
      const perfil = await f.accessProfile(tenant, 'CLINIC');

      await expectDbError(
        asAppInTenant(db.owner, tenant, (app) =>
          new DbFixtures(app).grantPermission(tenant, perfil, 'order.read'),
        ),
        MISMATCH,
      );
    });
  });

  describe('mudança de audiência do perfil', () => {
    it('recusa mudar a audiência de um perfil que já tem permissões', async () => {
      const perfil = await f.accessProfile(tenant, 'LAB');
      await f.grantPermission(tenant, perfil, 'order.read');

      await expectDbError(
        db.owner.query("UPDATE access_profiles SET audience = 'CLINIC' WHERE id = $1", [perfil]),
        MISMATCH,
      );
    });

    it('recusa mudar a audiência de um perfil já atribuído', async () => {
      const perfil = await f.accessProfile(tenant, 'LAB');
      const vinculo = await f.membership(tenant);
      await f.assignProfile(tenant, vinculo, perfil, { scope_type: 'TENANT' });

      await expectDbError(
        db.owner.query("UPDATE access_profiles SET audience = 'CLINIC' WHERE id = $1", [perfil]),
        MISMATCH,
      );
    });

    it('permite mudar a audiência de um perfil ainda vazio', async () => {
      const perfil = await f.accessProfile(tenant, 'LAB');

      const { rowCount } = await db.owner.query(
        "UPDATE access_profiles SET audience = 'CLINIC' WHERE id = $1",
        [perfil],
      );
      expect(rowCount).toBe(1);
    });
  });
});
