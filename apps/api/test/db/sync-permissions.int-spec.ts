import { PERMISSIONS } from '@taxon/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

interface PermissionRow {
  readonly code: string;
  readonly audience: string;
  readonly description: string;
  readonly requires_mfa: boolean;
  readonly requires_credential: boolean;
  readonly requires_step_up: boolean;
}

const esperado = PERMISSIONS.map((p) => ({
  code: p.code,
  audience: p.audience,
  description: p.description,
  requires_mfa: p.requiresMfa,
  requires_credential: p.requiresCredential,
  requires_step_up: p.requiresStepUp,
})).sort((a, b) => (a.code < b.code ? -1 : 1)); // mesma ordem do COLLATE "C"

describe('[RN-PRM-09] sincronização do catálogo de permissões', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.drop();
  });

  async function linhas(): Promise<PermissionRow[]> {
    const { rows } = await db.owner.query<PermissionRow>(
      'SELECT code, audience, description, requires_mfa, requires_credential, requires_step_up FROM permissions ORDER BY code COLLATE "C"',
    );
    return rows;
  }

  it('grava na tabela exatamente o catálogo de @taxon/shared', async () => {
    await syncPermissions(db.owner);

    expect(await linhas()).toEqual(esperado);
  });

  it('é idempotente e corrige descrições e flags alteradas no banco', async () => {
    await db.owner.query(
      "UPDATE permissions SET description = 'adulterada', requires_mfa = false, requires_step_up = false WHERE code = 'report.sign'",
    );

    await syncPermissions(db.owner);
    await syncPermissions(db.owner);

    const sign = (await linhas()).find((r) => r.code === 'report.sign');
    expect(sign).toMatchObject({ requires_mfa: true, requires_step_up: true });
    expect(sign?.description).not.toBe('adulterada');
    expect(await linhas()).toHaveLength(PERMISSIONS.length);
  });

  it('recusa sincronizar se o banco tiver permissão fora do catálogo (código órfão)', async () => {
    await db.owner.query(
      "INSERT INTO permissions (code, audience, description, requires_mfa, requires_credential) VALUES ('legacy.removed', 'LAB', 'antiga', false, false)",
    );

    await expect(syncPermissions(db.owner)).rejects.toThrow(/legacy\.removed/);
  });
});
