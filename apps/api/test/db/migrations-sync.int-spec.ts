import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { pendingMigrations } from '../support/db/drizzle-sync.js';

const SCHEMA_REAL = fileURLToPath(new URL('../../src/core/db/schema/index.ts', import.meta.url));
const SCHEMA_DIVERGENTE = fileURLToPath(
  new URL('../fixtures/drizzle/divergent-schema.ts', import.meta.url),
);

describe('[RN-DB-01] schema Drizzle e migrations comitadas estão sincronizados', () => {
  it('o schema real não gera nenhuma migration pendente', async () => {
    expect(await pendingMigrations(SCHEMA_REAL)).toEqual([]);
  });

  it('um schema com tabela fora das migrations é detectado', async () => {
    const pendentes = await pendingMigrations(SCHEMA_DIVERGENTE);

    expect(pendentes).toHaveLength(1);
    expect(pendentes[0]?.sql).toContain('"tabela_sem_migration"');
  });
});
