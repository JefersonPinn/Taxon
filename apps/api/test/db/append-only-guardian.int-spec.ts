import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { APPEND_ONLY_TABLES, TENANT_TABLES } from '../../src/core/db/catalog.js';
import { expectDbError } from '../support/db/errors.js';
import {
  asAppInTenant,
  createTestDatabase,
  type TestDatabase,
} from '../support/db/test-database.js';

/**
 * [RN-AUD-01] [RN-REP-05] Guardião append-only (CLAUDE.md §6.4): nenhuma tabela da lista
 * aceita UPDATE, DELETE ou TRUNCATE — nem pelo dono das tabelas (trigger), nem pela
 * aplicação (privilégio revogado).
 */
describe('[RN-AUD-01] guardião append-only', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.drop();
  });

  it('as tabelas com trigger append-only são exatamente as do catálogo', async () => {
    const { rows } = await db.owner.query<{ tabela: string }>(
      `SELECT DISTINCT c.relname AS tabela
         FROM pg_trigger t
         JOIN pg_class c ON c.oid = t.tgrelid
        WHERE NOT t.tgisinternal AND t.tgname = c.relname || '_append_only'`,
    );

    expect(new Set(rows.map((r) => r.tabela))).toEqual(new Set(APPEND_ONLY_TABLES));
  });

  it('as tabelas append-only são todas de domínio', () => {
    for (const tabela of APPEND_ONLY_TABLES) {
      expect(TENANT_TABLES).toContain(tabela);
    }
  });

  describe.each(APPEND_ONLY_TABLES)('%s', (tabela) => {
    it('o dono das tabelas não consegue UPDATE (trigger)', async () => {
      await expectDbError(db.owner.query(`UPDATE ${tabela} SET tenant_id = tenant_id`), {
        code: 'P0001',
        message: /APPEND_ONLY/,
      });
    });

    it('o dono das tabelas não consegue DELETE (trigger)', async () => {
      await expectDbError(db.owner.query(`DELETE FROM ${tabela}`), {
        code: 'P0001',
        message: /APPEND_ONLY/,
      });
    });

    it('o dono das tabelas não consegue TRUNCATE (trigger)', async () => {
      await expectDbError(db.owner.query(`TRUNCATE ${tabela} CASCADE`), {
        code: 'P0001',
        message: /APPEND_ONLY/,
      });
    });

    it('a aplicação não tem privilégio de UPDATE nem de DELETE', async () => {
      await expectDbError(
        asAppInTenant(db.owner, null, (c) => c.query(`UPDATE ${tabela} SET tenant_id = tenant_id`)),
        { code: '42501' },
      );
      await expectDbError(
        asAppInTenant(db.owner, null, (c) => c.query(`DELETE FROM ${tabela}`)),
        { code: '42501' },
      );
    });
  });
});
