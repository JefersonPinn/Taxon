import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DbFixtures } from '../../../test/support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../../../test/support/db/test-database.js';
import { testServerUrl, urlForDatabase } from '../../../test/support/db/urls.js';
import { syncPermissions } from '../db/seed/sync-permissions.js';
import { TenantDatabase } from '../db/tenant-database.js';
import { SessionGrantsRepository } from './session-grants.repository.js';

describe('SessionGrantsRepository — perfis do vínculo lidos a cada request', () => {
  let db: TestDatabase;
  let pool: pg.Pool;
  let f: DbFixtures;
  let repo: SessionGrantsRepository;
  let tenant: string;

  const vinculo = async (t = tenant) => {
    const membershipId = await f.membership(t);
    const { rows } = await db.owner.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [membershipId],
    );
    return { tenantId: t, membershipId, userId: rows[0]?.user_id ?? '' };
  };

  beforeAll(async () => {
    db = await createTestDatabase();
    await syncPermissions(db.owner);
    f = new DbFixtures(db.owner);
    pool = new pg.Pool({ connectionString: urlForDatabase(testServerUrl(), db.name) });
    repo = new SessionGrantsRepository(new TenantDatabase(pool));
    tenant = await f.tenant();
  });

  afterAll(async () => {
    await pool.end();
    await db.drop();
  });

  it('devolve cada perfil atribuído com nome, escopo e permissões', async () => {
    const s = await vinculo();
    const unidade = await f.labUnit(tenant);
    const rt = await f.accessProfile(tenant, 'LAB');
    await db.owner.query("UPDATE access_profiles SET name = 'RT' WHERE id = $1", [rt]);
    await f.grantPermission(tenant, rt, 'report.sign');
    await f.grantPermission(tenant, rt, 'order.read');
    await f.assignProfile(tenant, s.membershipId, rt, {
      scope_type: 'LAB_UNIT',
      lab_unit_id: unidade,
    });

    const grants = (await repo.load(s))?.grants;

    expect(grants).toEqual([
      {
        profileId: rt,
        profileName: 'RT',
        permissions: ['order.read', 'report.sign'],
        scope: { type: 'LAB_UNIT', labUnitId: unidade },
      },
    ]);
  });

  it('converte cada tipo de escopo', async () => {
    const s = await vinculo();
    const clinica = await f.clinic(tenant);
    const filial = await f.branch(tenant, clinica);
    const membershipClinica = await f.membership(tenant, 'CLINIC');
    const { rows } = await db.owner.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [membershipClinica],
    );
    const sc = {
      tenantId: tenant,
      membershipId: membershipClinica,
      userId: rows[0]?.user_id ?? '',
    };
    const lab = await f.accessProfile(tenant, 'LAB');
    const vet = await f.accessProfile(tenant, 'CLINIC');
    await f.assignProfile(tenant, s.membershipId, lab, { scope_type: 'TENANT' });
    await f.assignProfile(tenant, sc.membershipId, vet, {
      scope_type: 'CLINIC',
      clinic_id: clinica,
    });
    await f.assignProfile(tenant, sc.membershipId, vet, {
      scope_type: 'CLINIC_BRANCH',
      clinic_branch_id: filial,
    });

    const escoposLab = (await repo.load(s))?.grants.map((g) => g.scope);
    const escoposClinica = (await repo.load(sc))?.grants.map((g) => g.scope);

    expect(escoposLab).toEqual([{ type: 'TENANT' }]);
    expect(escoposClinica).toEqual(
      expect.arrayContaining([
        { type: 'CLINIC', clinicId: clinica },
        { type: 'CLINIC_BRANCH', clinicBranchId: filial },
      ]),
    );
  });

  it('vínculo ativo sem perfis devolve lista vazia', async () => {
    expect((await repo.load(await vinculo()))?.grants).toEqual([]);
  });

  it('informa se o usuário configurou MFA, lido a cada request', async () => {
    const s = await vinculo();
    const antes = (await repo.load(s))?.mfaEnabled;

    await db.owner.query('UPDATE users SET mfa_enabled = true WHERE id = $1', [s.userId]);

    expect({ antes, depois: (await repo.load(s))?.mfaEnabled }).toEqual({
      antes: false,
      depois: true,
    });
  });

  it('ignora perfil desativado', async () => {
    const s = await vinculo();
    const perfil = await f.accessProfile(tenant, 'LAB');
    await f.grantPermission(tenant, perfil, 'order.read');
    await f.assignProfile(tenant, s.membershipId, perfil, { scope_type: 'TENANT' });
    await db.owner.query('UPDATE access_profiles SET is_active = false WHERE id = $1', [perfil]);

    expect((await repo.load(s))?.grants).toEqual([]);
  });

  it.each([
    ['vínculo inativo', "UPDATE memberships SET status = 'INATIVO' WHERE id = $1", 'membershipId'],
    ['usuário inativo', "UPDATE users SET status = 'INATIVO' WHERE id = $1", 'userId'],
    ['tenant inativo', "UPDATE tenants SET status = 'INATIVO' WHERE id = $1", 'tenantId'],
  ] as const)('%s invalida a sessão (null)', async (_caso, sql, chave) => {
    const t = await f.tenant();
    const s = await vinculo(t);
    await db.owner.query(sql, [s[chave]]);

    expect(await repo.load(s)).toBeNull();
  });

  it('vínculo de outro usuário invalida a sessão', async () => {
    const s = await vinculo();
    const outro = await vinculo();

    expect(await repo.load({ ...s, userId: outro.userId })).toBeNull();
  });

  it('vínculo de outro tenant invalida a sessão (RLS)', async () => {
    const s = await vinculo();
    const outroTenant = await f.tenant();

    expect(await repo.load({ ...s, tenantId: outroTenant })).toBeNull();
  });
});
