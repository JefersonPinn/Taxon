import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const EXTENSOES_OBRIGATORIAS = ['btree_gist', 'citext', 'pgcrypto'];

describe('Postgres de teste', () => {
  const connectionString = process.env.TEST_DATABASE_URL;
  let client: pg.Client;

  beforeAll(async () => {
    if (!connectionString) {
      throw new Error('TEST_DATABASE_URL não definida. Veja .env.example.');
    }
    client = new pg.Client({ connectionString });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
  });

  it('está acessível e na versão 16 ou superior', async () => {
    const { rows } = await client.query<{ versao: number }>(
      "select current_setting('server_version_num')::int as versao",
    );

    expect(rows[0]?.versao).toBeGreaterThanOrEqual(160000);
  });

  it('oferece as extensões exigidas pelo schema', async () => {
    const { rows } = await client.query<{ name: string }>(
      'select name from pg_available_extensions where name = any($1) order by name',
      [EXTENSOES_OBRIGATORIAS],
    );

    expect(rows.map((r) => r.name)).toEqual(EXTENSOES_OBRIGATORIAS);
  });
});
