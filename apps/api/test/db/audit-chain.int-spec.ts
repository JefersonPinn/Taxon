import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DbFixtures } from '../support/db/fixtures.js';
import {
  asAppInTenant,
  createTestDatabase,
  type TestDatabase,
} from '../support/db/test-database.js';

interface LinhaAuditoria {
  seq: string;
  prev_hash: string;
  row_hash: string;
  occurred_at: Date;
}

describe('trilha de auditoria', () => {
  let db: TestDatabase;
  let f: DbFixtures;

  beforeAll(async () => {
    db = await createTestDatabase();
    f = new DbFixtures(db.owner);
  });

  afterAll(async () => {
    await db.drop();
  });

  const linhas = async (tenant: string) =>
    (
      await db.owner.query<LinhaAuditoria>(
        'SELECT seq, prev_hash, row_hash, occurred_at FROM audit_logs WHERE tenant_id = $1 ORDER BY seq',
        [tenant],
      )
    ).rows;

  const verificar = async (tenant: string) =>
    (
      await db.owner.query<{ quebra: string | null }>('SELECT audit_verify_chain($1) AS quebra', [
        tenant,
      ])
    ).rows[0]?.quebra;

  it('[RN-AUD-04] usa o horário do servidor, ignorando occurred_at enviado pelo cliente', async () => {
    const tenant = await f.tenant();
    await f.auditLog(tenant, { occurred_at: '2001-01-01T00:00:00Z' });

    const [linha] = await linhas(tenant);
    const { rows } = await db.owner.query<{ agora: Date }>('SELECT now() AS agora');
    const agora = rows[0]?.agora ?? new Date(0);

    expect(Math.abs((linha?.occurred_at.getTime() ?? 0) - agora.getTime())).toBeLessThan(5000);
  });

  it('[RN-AUD-06] numera em sequência por tenant e encadeia cada linha à anterior', async () => {
    const tenant = await f.tenant();
    await f.auditLog(tenant);
    await f.auditLog(tenant);
    await f.auditLog(tenant);

    const [a, b, c] = await linhas(tenant);

    expect([a?.seq, b?.seq, c?.seq]).toEqual(['1', '2', '3']);
    expect(a?.prev_hash).toBe('0'.repeat(64));
    expect(b?.prev_hash).toBe(a?.row_hash);
    expect(c?.prev_hash).toBe(b?.row_hash);
    expect(a?.row_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('[RN-AUD-06] mantém cadeias independentes por tenant', async () => {
    const t1 = await f.tenant();
    const t2 = await f.tenant();
    await f.auditLog(t1);
    await f.auditLog(t2);

    expect((await linhas(t1))[0]?.seq).toBe('1');
    expect((await linhas(t2))[0]?.seq).toBe('1');
  });

  it('[RN-AUD-06] 1000 inserções concorrentes formam uma cadeia contínua e válida', async () => {
    const tenant = await f.tenant();

    await Promise.all(
      Array.from({ length: 1000 }, (_, i) =>
        asAppInTenant(db.owner, tenant, (c) =>
          c.query(
            `INSERT INTO audit_logs (tenant_id, id, entity_name, entity_id, action)
             VALUES ($1, gen_random_uuid(), 'concorrencia', gen_random_uuid(), $2)`,
            [tenant, `ACAO_${i}`],
          ),
        ),
      ),
    );

    const todas = await linhas(tenant);
    expect(todas.map((l) => Number(l.seq))).toEqual(Array.from({ length: 1000 }, (_, i) => i + 1));
    expect(await verificar(tenant)).toBeNull();
  }, 60000);

  it('[RN-AUD-06] o verificador aponta a primeira linha adulterada', async () => {
    const tenant = await f.tenant();
    for (let i = 0; i < 5; i++) {
      await f.auditLog(tenant);
    }
    expect(await verificar(tenant)).toBeNull();

    // Simula adulteração por quem tem acesso privilegiado ao banco.
    const client = await db.owner.connect();
    try {
      await client.query('BEGIN');
      await client.query('ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_append_only');
      await client.query(
        "UPDATE audit_logs SET action = 'ADULTERADA' WHERE tenant_id = $1 AND seq = 3",
        [tenant],
      );
      await client.query('ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_append_only');
      await client.query('COMMIT');
    } finally {
      client.release();
    }

    expect(await verificar(tenant)).toBe('3');
  });

  it('a aplicação consegue inserir e ler auditoria do próprio tenant', async () => {
    const tenant = await f.tenant();

    const total = await asAppInTenant(db.owner, tenant, async (c) => {
      await c.query(
        `INSERT INTO audit_logs (tenant_id, id, entity_name, entity_id, action)
         VALUES ($1, gen_random_uuid(), 'pedido', gen_random_uuid(), 'CREATE')`,
        [tenant],
      );
      return Number(
        (await c.query<{ n: string }>('SELECT count(*) AS n FROM audit_logs')).rows[0]?.n,
      );
    });

    expect(total).toBe(1);
  });
});
