import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { inject } from 'vitest';
import { APP_DB_ROLE } from '../../../src/core/db/catalog.js';
import { dropDatabase } from './drop-database.js';
import { TEST_DATABASE_PREFIX, testServerUrl, urlForDatabase } from './urls.js';

export interface TestDatabase {
  readonly name: string;
  /** Conexões como dono das tabelas (sem RLS) — para preparar cenários. */
  readonly owner: pg.Pool;
  drop(): Promise<void>;
}

/** Cria um banco exclusivo para o arquivo de teste, clonado do template migrado. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const serverUrl = testServerUrl();
  const template = inject('templateDatabase');
  const name = `${TEST_DATABASE_PREFIX}${randomBytes(6).toString('hex')}`;

  const admin = new pg.Client({ connectionString: serverUrl });
  await admin.connect();
  try {
    await createWithRetry(admin, name, template);
  } finally {
    await admin.end();
  }

  const owner = new pg.Pool({ connectionString: urlForDatabase(serverUrl, name), max: 10 });

  return {
    name,
    owner,
    async drop() {
      await owner.end();
      const cleaner = new pg.Client({ connectionString: serverUrl });
      await cleaner.connect();
      try {
        await dropDatabase(cleaner, name);
      } finally {
        await cleaner.end();
      }
    },
  };
}

async function createWithRetry(admin: pg.Client, name: string, template: string): Promise<void> {
  for (let tentativa = 1; ; tentativa++) {
    try {
      await admin.query(`CREATE DATABASE "${name}" TEMPLATE "${template}"`);
      return;
    } catch (erro) {
      // 55006: template em uso por outra criação concorrente — tenta de novo.
      const code = (erro as { code?: string }).code;
      if (code !== '55006' || tentativa >= 20) {
        throw erro;
      }
      await new Promise((resolve) => setTimeout(resolve, 50 * tentativa));
    }
  }
}

/**
 * Executa `fn` numa transação como o papel da aplicação (sujeito a RLS), com o tenant
 * definido em `app.tenant_id` — exatamente como a API fará (CLAUDE.md §6.1).
 */
export async function asAppInTenant<T>(
  pool: pg.Pool,
  tenantId: string | null,
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL ROLE ${APP_DB_ROLE}`);
    if (tenantId !== null) {
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    }
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (erro) {
    await client.query('ROLLBACK');
    throw erro;
  } finally {
    client.release();
  }
}
