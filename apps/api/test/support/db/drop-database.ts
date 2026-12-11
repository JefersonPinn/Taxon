import type pg from 'pg';

/**
 * Remove um banco de teste. O DROP simples encerra sozinho os workers de autovacuum
 * (comuns logo após migrar 46 tabelas) e espera por eles; já o `WITH (FORCE)` de um
 * usuário sem superuser falha com 42501 ao tentar encerrá-los. Por isso o FORCE fica
 * só para o caso de sobrar uma conexão real de cliente (55006).
 */
export async function dropDatabase(admin: pg.Client, name: string): Promise<void> {
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${name}"`);
  } catch (erro) {
    if ((erro as { code?: string }).code !== '55006') {
      throw erro;
    }
    await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  }
}
