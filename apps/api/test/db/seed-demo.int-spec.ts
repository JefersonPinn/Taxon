import { PROFILE_TEMPLATES } from '@taxon/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_TENANT_CNPJ, seedDemo } from '../../src/core/db/seed/seed-demo.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

const TABELAS = [
  'tenants',
  'users',
  'lab_units',
  'memberships',
  'access_profiles',
  'access_profile_permissions',
  'membership_profiles',
  'species',
  'sample_types',
  'analytes',
  'exams',
  'exam_analytes',
  'reference_ranges',
] as const;

describe('[RN-SEED-01] seed do tenant demo', () => {
  let db: TestDatabase;
  let tenantId: string;

  beforeAll(async () => {
    db = await createTestDatabase();
    await syncPermissions(db.owner);
    await seedDemo(db.owner);
    const { rows } = await db.owner.query<{ id: string }>(
      'SELECT id FROM tenants WHERE cnpj = $1',
      [DEMO_TENANT_CNPJ],
    );
    tenantId = rows[0]?.id ?? '';
  });

  afterAll(async () => {
    await db.drop();
  });

  async function contagens(): Promise<Record<string, number>> {
    const resultado: Record<string, number> = {};
    for (const tabela of TABELAS) {
      const { rows } = await db.owner.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM ${tabela}`,
      );
      resultado[tabela] = rows[0]?.n ?? 0;
    }
    return resultado;
  }

  it('cria o tenant demo', () => {
    expect(tenantId).not.toBe('');
  });

  it('clona os perfis-modelo com exatamente as permissões de @taxon/shared', async () => {
    const { rows } = await db.owner.query<{
      template_key: string;
      audience: string;
      perms: string[];
    }>(
      `SELECT p.template_key, p.audience, array_agg(pp.permission_code ORDER BY pp.permission_code) AS perms
         FROM access_profiles p
         JOIN access_profile_permissions pp ON pp.tenant_id = p.tenant_id AND pp.profile_id = p.id
        WHERE p.tenant_id = $1
        GROUP BY p.template_key, p.audience`,
      [tenantId],
    );

    const esperado = PROFILE_TEMPLATES.map((t) => ({
      template_key: t.key,
      audience: t.audience,
      perms: [...t.permissions].sort(),
    }));
    const porChave = (a: { template_key: string }, b: { template_key: string }) =>
      a.template_key.localeCompare(b.template_key);
    expect(rows.map((r) => ({ ...r, perms: [...r.perms].sort() })).sort(porChave)).toEqual(
      esperado.sort(porChave),
    );
  });

  it('o dono do laboratório recebe todos os perfis LAB com escopo TENANT', async () => {
    const { rows } = await db.owner.query<{
      member_type: string;
      template_key: string;
      scope_type: string;
    }>(
      `SELECT m.member_type, p.template_key, mp.scope_type
         FROM memberships m
         JOIN membership_profiles mp ON mp.tenant_id = m.tenant_id AND mp.membership_id = m.id
         JOIN access_profiles p ON p.tenant_id = mp.tenant_id AND p.id = mp.profile_id
        WHERE m.tenant_id = $1
        ORDER BY p.template_key`,
      [tenantId],
    );

    const lab = PROFILE_TEMPLATES.filter((t) => t.audience === 'LAB')
      .map((t) => t.key)
      .sort();
    expect(rows.map((r) => r.template_key)).toEqual(lab);
    expect(new Set(rows.map((r) => `${r.member_type}/${r.scope_type}`))).toEqual(
      new Set(['LAB/TENANT']),
    );
  });

  it('cadastra as espécies comuns, incluindo cão e gato', async () => {
    const { rows } = await db.owner.query<{ common_name: string }>(
      'SELECT common_name FROM species WHERE tenant_id = $1',
      [tenantId],
    );

    expect(rows.map((r) => r.common_name)).toEqual(expect.arrayContaining(['Cão', 'Gato']));
    expect(rows.length).toBeGreaterThan(2);
  });

  it('todo analito do hemograma tem faixa vigente para cão e para gato', async () => {
    const { rows } = await db.owner.query<{ code: string; especies: string[] }>(
      `SELECT a.code, array_agg(DISTINCT s.common_name ORDER BY s.common_name) AS especies
         FROM exams e
         JOIN exam_analytes ea ON ea.tenant_id = e.tenant_id AND ea.exam_id = e.id
         JOIN analytes a ON a.tenant_id = ea.tenant_id AND a.id = ea.analyte_id
         LEFT JOIN reference_ranges r ON r.tenant_id = a.tenant_id AND r.analyte_id = a.id AND r.valid_to IS NULL
         LEFT JOIN species s ON s.tenant_id = r.tenant_id AND s.id = r.species_id
        WHERE e.tenant_id = $1 AND e.code = 'HEMOGRAMA'
        GROUP BY a.code`,
      [tenantId],
    );

    expect(rows.length).toBeGreaterThan(0);
    expect(rows).toEqual(rows.map((r) => ({ code: r.code, especies: ['Cão', 'Gato'] })));
  });

  it('é idempotente: rodar de novo não duplica nada', async () => {
    const antes = await contagens();

    await seedDemo(db.owner);

    expect(await contagens()).toEqual(antes);
  });
});

describe('[RN-SEED-01] seed do tenant demo é atômico', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.drop();
  });

  it('sem o catálogo de permissões sincronizado, falha e não deixa nada gravado', async () => {
    await expect(seedDemo(db.owner)).rejects.toMatchObject({ code: '23503' });

    const { rows } = await db.owner.query<{ n: number }>(
      'SELECT (SELECT count(*) FROM tenants) + (SELECT count(*) FROM users) AS n',
    );
    expect(Number(rows[0]?.n)).toBe(0);
  });
});
