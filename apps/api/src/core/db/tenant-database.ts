import { Inject, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { APP_DB_ROLE } from './catalog.js';

export const DB_POOL = Symbol('DbPool');

/**
 * Executa trabalho numa transação como o papel da aplicação, com `app.tenant_id` definido
 * — toda leitura e escrita de domínio passa por aqui, sujeita a RLS (CLAUDE.md §6.1).
 * O `SET LOCAL ROLE` vale também quando a conexão já é do papel da aplicação.
 */
@Injectable()
export class TenantDatabase {
  constructor(@Inject(DB_POOL) private readonly pool: pg.Pool) {}

  async run<T>(tenantId: string, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SET LOCAL ROLE ${APP_DB_ROLE}`);
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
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
}
