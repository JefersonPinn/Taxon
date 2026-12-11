import { sql, type SQL } from 'drizzle-orm';
import { customType, pgPolicy, timestamp, type AnyPgColumn } from 'drizzle-orm/pg-core';

/** Texto case-insensitive (e-mails, nomes únicos). Requer a extensão citext. */
export const citext = customType<{ data: string }>({
  dataType: () => 'citext',
});

/** Dados binários (dados pessoais cifrados, chaves embrulhadas). */
export const bytea = customType<{ data: Buffer }>({
  dataType: () => 'bytea',
});

export const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
export const updatedAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

/**
 * Isolamento por tenant (CLAUDE.md §6.1). `nullif` faz uma sessão sem tenant (ou com o
 * valor resetado para '') não enxergar nenhuma linha, em vez de falhar no cast.
 */
const TENANT_MATCH = sql`tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid`;

export const tenantIsolation = () =>
  pgPolicy('tenant_isolation', {
    as: 'permissive',
    for: 'all',
    using: TENANT_MATCH,
    withCheck: TENANT_MATCH,
  });

/** `coluna IN ('A', 'B', ...)` a partir das enumerações de @taxon/shared. */
export function inList(column: AnyPgColumn, values: readonly string[]): SQL {
  const literais = values.map((v) => `'${v.replaceAll("'", "''")}'`).join(', ');
  return sql`${column} IN (${sql.raw(literais)})`;
}
