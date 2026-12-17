import { ORDER_STATUSES, type OrderStatus } from '../domain/enums.js';
import type { StateMachine, Transition } from './state-machine.js';

export const ORDER_EVENTS = ['VALIDATE', 'SAMPLE_RECEIVED', 'ITEMS_SETTLED', 'CANCEL'] as const;
export type OrderEvent = (typeof ORDER_EVENTS)[number];

export const ORDER_GUARDS = ['ALL_ITEMS_SETTLED'] as const;
export type OrderGuard = (typeof ORDER_GUARDS)[number];

type Linha = Transition<OrderStatus, OrderEvent, OrderGuard>;

const linha = (
  from: OrderStatus,
  event: OrderEvent,
  to: OrderStatus,
  requires: Linha['requires'],
  extra: Partial<Pick<Linha, 'reasonRequired' | 'guards'>> = {},
): Linha => ({ from, event, to, requires, reasonRequired: false, guards: [], ...extra });

const cancelar = (from: OrderStatus, requires: Linha['requires']) =>
  linha(from, 'CANCEL', 'CANCELADO', requires, { reasonRequired: true });

/**
 * Pedido (PLANEJAMENTO §8.2). Depois de EM_ANALISE o status sai de `deriveOrderStatus`:
 * cancelar em análise cancela os itens abertos e, se algum já foi liberado, o pedido termina
 * CONCLUIDO. A linha sem permissão é a conclusão automática.
 */
export const ORDER_MACHINE: StateMachine<OrderStatus, OrderEvent, OrderGuard> = {
  states: ORDER_STATUSES,
  events: ORDER_EVENTS,
  transitions: [
    linha('SOLICITADO', 'VALIDATE', 'AGUARDANDO_COLETA', ['order.validate']),
    linha('AGUARDANDO_COLETA', 'SAMPLE_RECEIVED', 'EM_ANALISE', ['sample.receive']),
    linha('SOLICITADO', 'SAMPLE_RECEIVED', 'EM_ANALISE', ['sample.receive', 'order.validate']),
    linha('EM_ANALISE', 'ITEMS_SETTLED', 'CONCLUIDO', [], { guards: ['ALL_ITEMS_SETTLED'] }),
    cancelar('SOLICITADO', ['order.cancel']),
    cancelar('SOLICITADO', ['clinic.order.cancel']),
    cancelar('AGUARDANDO_COLETA', ['order.cancel']),
    cancelar('AGUARDANDO_COLETA', ['clinic.order.cancel']),
    cancelar('EM_ANALISE', ['order.cancel']),
  ],
};
