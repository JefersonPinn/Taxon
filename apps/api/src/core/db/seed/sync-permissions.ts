import { PERMISSIONS } from '@taxon/shared';
import type pg from 'pg';

/**
 * Sincroniza o catálogo de @taxon/shared na tabela `permissions` (idempotente).
 * Remover uma permissão exige uma migration explícita (perfis podem referenciá-la),
 * por isso um código órfão no banco interrompe a sincronização em vez de ser apagado.
 */
export async function syncPermissions(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ code: string }>(
      'SELECT code FROM permissions WHERE NOT (code = ANY($1::text[]))',
      [PERMISSIONS.map((p) => p.code)],
    );
    if (rows.length > 0) {
      const orfaos = rows.map((r) => r.code).join(', ');
      throw new Error(`Permissões no banco fora do catálogo: ${orfaos}`);
    }
    await client.query(
      `INSERT INTO permissions (code, audience, description, requires_mfa, requires_credential)
       SELECT * FROM jsonb_to_recordset($1::jsonb)
         AS p(code text, audience text, description text, requires_mfa boolean, requires_credential boolean)
       ON CONFLICT (code) DO UPDATE SET
         audience = EXCLUDED.audience,
         description = EXCLUDED.description,
         requires_mfa = EXCLUDED.requires_mfa,
         requires_credential = EXCLUDED.requires_credential`,
      [
        JSON.stringify(
          PERMISSIONS.map((p) => ({
            code: p.code,
            audience: p.audience,
            description: p.description,
            requires_mfa: p.requiresMfa,
            requires_credential: p.requiresCredential,
          })),
        ),
      ],
    );
    await client.query('COMMIT');
  } catch (erro) {
    await client.query('ROLLBACK');
    throw erro;
  } finally {
    client.release();
  }
}
