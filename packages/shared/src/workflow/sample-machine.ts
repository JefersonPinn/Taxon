import { SAMPLE_STATUSES, type SampleStatus } from '../domain/enums.js';
import type { StateMachine, Transition } from './state-machine.js';

export const SAMPLE_EVENTS = [
  'TRANSFER',
  'RECEIVE_AT_UNIT',
  'START_PROCESSING',
  'REJECT',
  'DISCARD',
] as const;
export type SampleEvent = (typeof SAMPLE_EVENTS)[number];

export type SampleGuard = never;

type Linha = Transition<SampleStatus, SampleEvent, SampleGuard>;

const linha = (
  from: SampleStatus,
  event: SampleEvent,
  to: SampleStatus,
  requires: Linha['requires'],
  reasonRequired = false,
): Linha => ({ from, event, to, requires, reasonRequired, guards: [] });

/**
 * Amostra (PLANEJAMENTO §8.3). O processamento começa com o primeiro resultado digitado de um
 * item atendido por ela. O motivo da rejeição é o código padronizado. REJEITADA e DESCARTADA
 * são terminais.
 */
export const SAMPLE_MACHINE: StateMachine<SampleStatus, SampleEvent, SampleGuard> = {
  states: SAMPLE_STATUSES,
  events: SAMPLE_EVENTS,
  transitions: [
    linha('RECEBIDA', 'TRANSFER', 'EM_TRANSITO', ['sample.transfer']),
    linha('EM_TRANSITO', 'RECEIVE_AT_UNIT', 'RECEBIDA', ['sample.transfer']),
    linha('RECEBIDA', 'START_PROCESSING', 'EM_PROCESSAMENTO', ['result.enter']),
    linha('RECEBIDA', 'REJECT', 'REJEITADA', ['sample.reject'], true),
    linha('EM_PROCESSAMENTO', 'REJECT', 'REJEITADA', ['sample.reject'], true),
    linha('RECEBIDA', 'DISCARD', 'DESCARTADA', ['sample.transfer']),
    linha('EM_PROCESSAMENTO', 'DISCARD', 'DESCARTADA', ['sample.transfer']),
  ],
};
