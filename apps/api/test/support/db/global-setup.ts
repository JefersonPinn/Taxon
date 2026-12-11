import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { runMigrations } from '../../../src/core/db/migrate.js';
import { dropDatabase } from './drop-database.js';
import { TEMPLATE_DATABASE, TEST_DATABASE_PREFIX, testServerUrl, urlForDatabase } from './urls.js';

/**
 * Executado uma vez por rodada de testes de integração: recria o banco template com todas
 * as migrations. Cada arquivo de teste clona o template (test-database.ts).
 */
export async function setup(project: TestProject): Promise<void> {
  const serverUrl = testServerUrl();
  const admin = new pg.Client({ connectionString: serverUrl });
  await admin.connect();
  try {
    const sobras = await admin.query<{ datname: string }>(
      // starts_with compara literalmente: em LIKE, '_' é curinga e 'taxon_t_%' casaria com 'taxon_test'.
      'SELECT datname FROM pg_database WHERE starts_with(datname, $1) OR datname = $2',
      [TEST_DATABASE_PREFIX, TEMPLATE_DATABASE],
    );
    for (const { datname } of sobras.rows) {
      await dropDatabase(admin, datname);
    }
    await admin.query(`CREATE DATABASE "${TEMPLATE_DATABASE}"`);
  } finally {
    await admin.end();
  }

  await runMigrations(urlForDatabase(serverUrl, TEMPLATE_DATABASE));
  project.provide('templateDatabase', TEMPLATE_DATABASE);
}

declare module 'vitest' {
  export interface ProvidedContext {
    templateDatabase: string;
  }
}
