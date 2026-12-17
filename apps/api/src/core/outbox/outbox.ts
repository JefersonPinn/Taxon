import { Inject, Injectable } from '@nestjs/common';
import type { Transaction } from '../db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../ids/id-generator.js';

export interface DomainEvent {
  readonly type: string;
  readonly aggregate: string;
  readonly aggregateId: string;
  /** Só ids: o worker relê o resto com o contexto certo, sem dado pessoal na fila. */
  readonly payload: Record<string, string>;
}

/**
 * Outbox (`domain_events`, CLAUDE.md §4.2): o evento entra na transação do caso de uso e
 * o efeito externo fica com o worker. `occurred_at` vem do banco.
 */
@Injectable()
export class Outbox {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async publish(tx: Transaction, tenantId: string, event: DomainEvent): Promise<void> {
    await tx.query(
      `INSERT INTO domain_events (tenant_id, id, type, aggregate, aggregate_id, payload)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        tenantId,
        this.ids.next(),
        event.type,
        event.aggregate,
        event.aggregateId,
        JSON.stringify(event.payload),
      ],
    );
  }
}
