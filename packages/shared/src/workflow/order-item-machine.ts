import { ORDER_ITEM_STATUSES, type OrderItemStatus } from '../domain/enums.js';
import type { StateMachine, Transition } from './state-machine.js';

export const ORDER_ITEM_EVENTS = [
  'SAMPLE_RECEIVED',
  'SUBMIT',
  'RETURN',
  'RELEASE',
  'AMEND',
  'SAMPLE_REJECTED',
  'CANCEL',
] as const;
export type OrderItemEvent = (typeof ORDER_ITEM_EVENTS)[number];

export const ORDER_ITEM_GUARDS = [
  'RESULTS_COMPLETE',
  'INDEPENDENT_REVIEW_DONE',
  'NOTIFIABLE_CHECKLIST_DONE',
  'NO_OTHER_VALID_SAMPLE',
  'ORDER_NOT_RECEIVED',
] as const;
export type OrderItemGuard = (typeof ORDER_ITEM_GUARDS)[number];

type Linha = Transition<OrderItemStatus, OrderItemEvent, OrderItemGuard>;

const linha = (
  from: OrderItemStatus,
  event: OrderItemEvent,
  to: OrderItemStatus,
  requires: Linha['requires'],
  extra: Partial<Pick<Linha, 'reasonRequired' | 'guards'>> = {},
): Linha => ({ from, event, to, requires, reasonRequired: false, guards: [], ...extra });

const CANCELAVEIS = ['EM_ANALISE', 'AGUARDANDO_RECOLETA', 'AGUARDANDO_LIBERACAO'] as const;

/** Item do pedido (PLANEJAMENTO §8.1). LIBERADO não volta: só ganha nova versão de laudo. */
export const ORDER_ITEM_MACHINE: StateMachine<OrderItemStatus, OrderItemEvent, OrderItemGuard> = {
  states: ORDER_ITEM_STATUSES,
  events: ORDER_ITEM_EVENTS,
  transitions: [
    linha('PENDENTE', 'SAMPLE_RECEIVED', 'EM_ANALISE', ['sample.receive']),
    linha('EM_ANALISE', 'SUBMIT', 'AGUARDANDO_LIBERACAO', ['result.submit'], {
      guards: ['RESULTS_COMPLETE', 'INDEPENDENT_REVIEW_DONE'],
    }),
    linha('AGUARDANDO_LIBERACAO', 'RETURN', 'EM_ANALISE', ['report.sign'], {
      reasonRequired: true,
    }),
    linha('AGUARDANDO_LIBERACAO', 'RELEASE', 'LIBERADO', ['report.sign'], {
      guards: ['NOTIFIABLE_CHECKLIST_DONE'],
    }),
    linha('LIBERADO', 'AMEND', 'LIBERADO', ['report.amend'], { reasonRequired: true }),
    linha('EM_ANALISE', 'SAMPLE_REJECTED', 'AGUARDANDO_RECOLETA', ['sample.reject'], {
      guards: ['NO_OTHER_VALID_SAMPLE'],
    }),
    linha('AGUARDANDO_RECOLETA', 'SAMPLE_RECEIVED', 'EM_ANALISE', ['sample.receive']),
    linha('PENDENTE', 'CANCEL', 'CANCELADO', ['order.cancel'], { reasonRequired: true }),
    linha('PENDENTE', 'CANCEL', 'CANCELADO', ['clinic.order.cancel'], {
      reasonRequired: true,
      guards: ['ORDER_NOT_RECEIVED'],
    }),
    ...CANCELAVEIS.map((from) =>
      linha(from, 'CANCEL', 'CANCELADO', ['order.cancel'], { reasonRequired: true }),
    ),
  ],
};
