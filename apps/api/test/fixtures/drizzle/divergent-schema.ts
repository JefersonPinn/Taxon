import { pgTable, uuid } from 'drizzle-orm/pg-core';

export * from '../../../src/core/db/schema/index.js';

/** Tabela que não existe em nenhuma migration — o guardião precisa detectá-la. */
export const tabelaSemMigration = pgTable('tabela_sem_migration', { id: uuid().primaryKey() });
