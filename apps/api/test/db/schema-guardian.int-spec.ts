import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  APP_DB_ROLE,
  APPEND_ONLY_TABLES,
  PLATFORM_TABLES,
  TENANT_TABLES,
} from '../../src/core/db/catalog.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

/**
 * Guardião de schema (PLANO_DE_TESTES §6): lê o catálogo do Postgres e verifica as
 * garantias de toda tabela, inclusive das que forem criadas no futuro.
 */
describe('[RN-TEN-05] guardião de schema multi-tenant', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db.drop();
  });

  const query = async <T extends object>(sql: string, params: unknown[] = []) =>
    (await db.owner.query<T>(sql, params)).rows;

  it('o banco tem exatamente as tabelas do catálogo (nenhuma esquecida, nenhuma sobrando)', async () => {
    const tabelas = await query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
    );

    expect(new Set(tabelas.map((t) => t.tablename))).toEqual(
      new Set([...PLATFORM_TABLES, ...TENANT_TABLES]),
    );
  });

  describe.each(TENANT_TABLES)('tabela de domínio %s', (tabela) => {
    it('tem tenant_id uuid NOT NULL', async () => {
      const [coluna] = await query<{ data_type: string; is_nullable: string }>(
        `SELECT data_type, is_nullable FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = $1 AND column_name = 'tenant_id'`,
        [tabela],
      );

      expect(coluna).toEqual({ data_type: 'uuid', is_nullable: 'NO' });
    });

    it('tem chave primária iniciando por tenant_id', async () => {
      const [pk] = await query<{ primeira: string }>(
        `SELECT a.attname AS primeira
           FROM pg_index i
           JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
          WHERE i.indrelid = $1::regclass AND i.indisprimary`,
        [tabela],
      );

      expect(pk?.primeira).toBe('tenant_id');
    });

    it('referencia tenants(id) pelo tenant_id', async () => {
      const fks = await query<{ conname: string }>(
        `SELECT c.conname
           FROM pg_constraint c
          WHERE c.contype = 'f'
            AND c.conrelid = $1::regclass
            AND c.confrelid = 'tenants'::regclass
            AND c.conkey = ARRAY[(SELECT attnum FROM pg_attribute
                                   WHERE attrelid = $1::regclass AND attname = 'tenant_id')]`,
        [tabela],
      );

      expect(fks).toHaveLength(1);
    });

    it('[RN-TEN-02] amarra pelo tenant_id toda FK para outra tabela de domínio', async () => {
      const fks = await query<{ conname: string; amarrada: boolean }>(
        `SELECT c.conname,
                EXISTS (
                  SELECT 1
                    FROM unnest(c.conkey, c.confkey) AS par(origem, destino)
                    JOIN pg_attribute ao ON ao.attrelid = c.conrelid AND ao.attnum = par.origem
                    JOIN pg_attribute ad ON ad.attrelid = c.confrelid AND ad.attnum = par.destino
                   WHERE ao.attname = 'tenant_id' AND ad.attname = 'tenant_id'
                ) AS amarrada
           FROM pg_constraint c
          WHERE c.contype = 'f'
            AND c.conrelid = $1::regclass
            AND c.confrelid::regclass::text = ANY($2)`,
        [tabela, [...TENANT_TABLES]],
      );

      expect(fks.filter((fk) => !fk.amarrada).map((fk) => fk.conname)).toEqual([]);
    });

    it('[RN-TEN-03] tem RLS habilitado com política por app.tenant_id em leitura e escrita', async () => {
      const [rls] = await query<{ relrowsecurity: boolean }>(
        'SELECT relrowsecurity FROM pg_class WHERE oid = $1::regclass',
        [tabela],
      );
      const politicas = await query<{ qual: string | null; with_check: string | null }>(
        `SELECT qual, with_check FROM pg_policies WHERE schemaname = 'public' AND tablename = $1`,
        [tabela],
      );

      expect(rls?.relrowsecurity).toBe(true);
      expect(politicas).toHaveLength(1);
      expect(politicas[0]?.qual).toContain('app.tenant_id');
      expect(politicas[0]?.with_check).toContain('app.tenant_id');
    });

    it('concede ao papel da aplicação exatamente os privilégios da sua categoria', async () => {
      const appendOnly = (APPEND_ONLY_TABLES as readonly string[]).includes(tabela);
      const [privilegios] = await query<Record<string, boolean>>(
        `SELECT has_table_privilege($1, $2, 'SELECT')   AS "select",
                has_table_privilege($1, $2, 'INSERT')   AS "insert",
                has_table_privilege($1, $2, 'UPDATE')   AS "update",
                has_table_privilege($1, $2, 'DELETE')   AS "delete",
                has_table_privilege($1, $2, 'TRUNCATE') AS "truncate"`,
        [APP_DB_ROLE, tabela],
      );

      expect(privilegios).toEqual({
        select: true,
        insert: true,
        update: !appendOnly,
        delete: !appendOnly,
        truncate: false,
      });
    });
  });

  describe.each(PLATFORM_TABLES)('tabela de plataforma %s', (tabela) => {
    it('não tem tenant_id obrigatório', async () => {
      const colunas = await query<{ is_nullable: string }>(
        `SELECT is_nullable FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = $1 AND column_name = 'tenant_id'`,
        [tabela],
      );

      expect(colunas.every((c) => c.is_nullable === 'YES')).toBe(true);
    });

    it('não concede TRUNCATE ao papel da aplicação', async () => {
      const [r] = await query<{ truncate: boolean }>(
        `SELECT has_table_privilege($1, $2, 'TRUNCATE') AS truncate`,
        [APP_DB_ROLE, tabela],
      );

      expect(r?.truncate).toBe(false);
    });
  });

  it('o papel da aplicação não é superusuário nem ignora RLS', async () => {
    const [papel] = await query<{ rolsuper: boolean; rolbypassrls: boolean }>(
      'SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = $1',
      [APP_DB_ROLE],
    );

    expect(papel).toEqual({ rolsuper: false, rolbypassrls: false });
  });
});
