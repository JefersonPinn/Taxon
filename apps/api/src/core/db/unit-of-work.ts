import { Injectable } from '@nestjs/common';
import type pg from 'pg';
import { RequestContext, type RequestActor } from '../context/request-context.js';
import { TenantDatabase } from './tenant-database.js';

export type Transaction = pg.PoolClient;

/**
 * Transação do caso de uso (CLAUDE.md §8), no tenant de quem chama — o tenant vem do
 * contexto preenchido a partir do token, nunca de parâmetro.
 */
@Injectable()
export class UnitOfWork {
  constructor(
    private readonly db: TenantDatabase,
    private readonly context: RequestContext,
  ) {}

  async run<T>(fn: (tx: Transaction, actor: RequestActor) => Promise<T>): Promise<T> {
    const actor = this.context.current()?.actor;
    if (actor === undefined) {
      throw new Error('UnitOfWork fora de uma requisição autenticada');
    }
    return await this.db.run(actor.tenantId, (tx) => fn(tx, actor));
  }
}
