import { describe, expect, it } from 'vitest';
import type { OrderItemStatus } from '../domain/enums.js';
import { deriveOrderStatus } from './derive-order-status.js';

describe('[RN-ORD-07] status do pedido derivado dos itens', () => {
  it.each<[readonly OrderItemStatus[], string]>([
    [['LIBERADO', 'LIBERADO'], 'CONCLUIDO'],
    [['LIBERADO', 'CANCELADO'], 'CONCLUIDO'],
    [['CANCELADO', 'CANCELADO'], 'CANCELADO'],
    [['CANCELADO'], 'CANCELADO'],
    [['LIBERADO', 'EM_ANALISE'], 'EM_ANALISE'],
    [['CANCELADO', 'PENDENTE'], 'EM_ANALISE'],
    [['AGUARDANDO_RECOLETA', 'LIBERADO'], 'EM_ANALISE'],
    [['AGUARDANDO_LIBERACAO'], 'EM_ANALISE'],
  ])('itens %j dão %s', (itens, esperado) => {
    expect(deriveOrderStatus(itens)).toBe(esperado);
  });

  it('pedido sem itens é um erro de programação', () => {
    expect(() => deriveOrderStatus([])).toThrow(new RangeError('Pedido sem itens.'));
  });
});
