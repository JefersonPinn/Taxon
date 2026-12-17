import type { OrderItemStatus, OrderStatus } from '../domain/enums.js';

/**
 * Status do pedido a partir dos itens, depois que a primeira amostra chega (PLANEJAMENTO §8.2):
 * todos em {LIBERADO, CANCELADO} com ao menos um LIBERADO dá CONCLUIDO; todos CANCELADO dá
 * CANCELADO; qualquer item aberto mantém EM_ANALISE.
 */
export function deriveOrderStatus(items: readonly OrderItemStatus[]): OrderStatus {
  if (items.length === 0) throw new RangeError('Pedido sem itens.');
  if (items.every((s) => s === 'CANCELADO')) return 'CANCELADO';
  if (items.every((s) => s === 'LIBERADO' || s === 'CANCELADO')) return 'CONCLUIDO';
  return 'EM_ANALISE';
}
