import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS_FOLDER, runMigrations } from '../../src/core/db/migrate.js';
import { dropDatabase } from '../support/db/drop-database.js';
import { TEST_DATABASE_PREFIX, testServerUrl, urlForDatabase } from '../support/db/urls.js';

describe('[RN-DB-02] migrations aplicadas do zero', () => {
  const name = `${TEST_DATABASE_PREFIX}${randomBytes(6).toString('hex')}`;
  const url = urlForDatabase(testServerUrl(), name);
  let db: pg.Pool;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: testServerUrl() });
    await admin.connect();
    try {
      await admin.query(`CREATE DATABASE "${name}"`);
    } finally {
      await admin.end();
    }
    db = new pg.Pool({ connectionString: url });
  });

  afterAll(async () => {
    await db.end();
    const admin = new pg.Client({ connectionString: testServerUrl() });
    await admin.connect();
    try {
      await dropDatabase(admin, name);
    } finally {
      await admin.end();
    }
  });

  async function aplicadas(): Promise<number> {
    const { rows } = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations',
    );
    return rows[0]?.n ?? 0;
  }

  it('aplica todas as migrations comitadas num banco vazio', async () => {
    const journal = JSON.parse(
      await readFile(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8'),
    ) as { entries: unknown[] };

    await runMigrations(url);

    expect(await aplicadas()).toBe(journal.entries.length);
  });

  it('rodar de novo não reaplica nada', async () => {
    const antes = await aplicadas();

    await runMigrations(url);

    expect(await aplicadas()).toBe(antes);
  });
});
