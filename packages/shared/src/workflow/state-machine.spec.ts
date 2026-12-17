import { describe, expect, it } from 'vitest';
import type { PermissionCode } from '../permissions/catalog.js';
import { ORDER_ITEM_MACHINE } from './order-item-machine.js';
import { ORDER_MACHINE } from './order-machine.js';
import { SAMPLE_MACHINE } from './sample-machine.js';
import { resolveTransition, type StateMachine } from './state-machine.js';

type QualquerMaquina = StateMachine<string, string, string>;

const resumo = (m: QualquerMaquina) =>
  m.transitions.map(
    (t) =>
      `${t.from} --${t.event}--> ${t.to} [${t.requires.join(' + ')}]` +
      (t.reasonRequired ? ' motivo' : '') +
      (t.guards.length > 0 ? ` {${t.guards.join(', ')}}` : ''),
  );

const todas = () => true;
const nenhuma = () => false;
const MOTIVO = 'Motivo informado pelo usuário';

const maquinas: readonly [string, QualquerMaquina][] = [
  ['item', ORDER_ITEM_MACHINE],
  ['pedido', ORDER_MACHINE],
  ['amostra', SAMPLE_MACHINE],
];

describe('[RN-ITEM-01] transições válidas', () => {
  it('a tabela do item segue o PLANEJAMENTO §8.1', () => {
    expect(resumo(ORDER_ITEM_MACHINE)).toEqual([
      'PENDENTE --SAMPLE_RECEIVED--> EM_ANALISE [sample.receive]',
      'EM_ANALISE --SUBMIT--> AGUARDANDO_LIBERACAO [result.submit] {RESULTS_COMPLETE, INDEPENDENT_REVIEW_DONE}',
      'AGUARDANDO_LIBERACAO --RETURN--> EM_ANALISE [report.sign] motivo',
      'AGUARDANDO_LIBERACAO --RELEASE--> LIBERADO [report.sign] {NOTIFIABLE_CHECKLIST_DONE}',
      'LIBERADO --AMEND--> LIBERADO [report.amend] motivo',
      'EM_ANALISE --SAMPLE_REJECTED--> AGUARDANDO_RECOLETA [sample.reject] {NO_OTHER_VALID_SAMPLE}',
      'AGUARDANDO_RECOLETA --SAMPLE_RECEIVED--> EM_ANALISE [sample.receive]',
      'PENDENTE --CANCEL--> CANCELADO [order.cancel] motivo',
      'PENDENTE --CANCEL--> CANCELADO [clinic.order.cancel] motivo {ORDER_NOT_RECEIVED}',
      'EM_ANALISE --CANCEL--> CANCELADO [order.cancel] motivo',
      'AGUARDANDO_RECOLETA --CANCEL--> CANCELADO [order.cancel] motivo',
      'AGUARDANDO_LIBERACAO --CANCEL--> CANCELADO [order.cancel] motivo',
    ]);
  });

  it('a tabela do pedido segue o PLANEJAMENTO §8.2', () => {
    expect(resumo(ORDER_MACHINE)).toEqual([
      'SOLICITADO --VALIDATE--> AGUARDANDO_COLETA [order.validate]',
      'AGUARDANDO_COLETA --SAMPLE_RECEIVED--> EM_ANALISE [sample.receive]',
      'SOLICITADO --SAMPLE_RECEIVED--> EM_ANALISE [sample.receive + order.validate]',
      'EM_ANALISE --ITEMS_SETTLED--> CONCLUIDO [] {ALL_ITEMS_SETTLED}',
      'SOLICITADO --CANCEL--> CANCELADO [order.cancel] motivo',
      'SOLICITADO --CANCEL--> CANCELADO [clinic.order.cancel] motivo',
      'AGUARDANDO_COLETA --CANCEL--> CANCELADO [order.cancel] motivo',
      'AGUARDANDO_COLETA --CANCEL--> CANCELADO [clinic.order.cancel] motivo',
      'EM_ANALISE --CANCEL--> CANCELADO [order.cancel] motivo',
    ]);
  });

  it('a tabela da amostra segue o PLANEJAMENTO §8.3', () => {
    expect(resumo(SAMPLE_MACHINE)).toEqual([
      'RECEBIDA --TRANSFER--> EM_TRANSITO [sample.transfer]',
      'EM_TRANSITO --RECEIVE_AT_UNIT--> RECEBIDA [sample.transfer]',
      'RECEBIDA --START_PROCESSING--> EM_PROCESSAMENTO [result.enter]',
      'RECEBIDA --REJECT--> REJEITADA [sample.reject] motivo',
      'EM_PROCESSAMENTO --REJECT--> REJEITADA [sample.reject] motivo',
      'RECEBIDA --DISCARD--> DESCARTADA [sample.transfer]',
      'EM_PROCESSAMENTO --DISCARD--> DESCARTADA [sample.transfer]',
    ]);
  });

  describe.each(maquinas)('máquina do %s', (_nome, maquina) => {
    it.each(maquina.transitions.map((t) => [resumo({ ...maquina, transitions: [t] })[0], t]))(
      'executa %s com exatamente as permissões exigidas',
      (_linha, t) => {
        const resultado = resolveTransition(maquina, {
          from: t.from,
          event: t.event,
          can: (p: PermissionCode) => t.requires.includes(p),
          reason: MOTIVO,
        });

        expect(resultado).toEqual({ ok: true, to: t.to, guards: t.guards });
      },
    );
  });

  it('com as duas permissões de cancelamento, vale a linha do laboratório, sem a guarda da clínica', () => {
    expect(
      resolveTransition(ORDER_ITEM_MACHINE, {
        from: 'PENDENTE',
        event: 'CANCEL',
        can: todas,
        reason: MOTIVO,
      }),
    ).toEqual({ ok: true, to: 'CANCELADO', guards: [] });
  });
});

describe('[RN-ITEM-02] transições inválidas', () => {
  describe.each(maquinas)('máquina do %s', (_nome, maquina) => {
    const validas = new Set(maquina.transitions.map((t) => `${t.from}|${t.event}`));
    const invalidas = maquina.states.flatMap((from) =>
      maquina.events
        .filter((event) => !validas.has(`${from}|${event}`))
        .map((event) => [from, event]),
    );

    it('há pares inválidos a conferir', () => {
      expect(invalidas.length).toBeGreaterThan(0);
    });

    it.each(invalidas)(
      '%s com %s dá INVALID_TRANSITION mesmo com todas as permissões',
      (from, event) => {
        expect(resolveTransition(maquina, { from, event, can: todas, reason: MOTIVO })).toEqual({
          ok: false,
          code: 'INVALID_TRANSITION',
        });
      },
    );

    it('nenhuma transição leva a um estado fora da máquina', () => {
      for (const t of maquina.transitions) {
        expect(maquina.states).toContain(t.from);
        expect(maquina.states).toContain(t.to);
        expect(maquina.events).toContain(t.event);
      }
    });
  });

  it('sem a permissão exigida dá PERMISSION_DENIED', () => {
    expect(
      resolveTransition(ORDER_ITEM_MACHINE, {
        from: 'EM_ANALISE',
        event: 'SUBMIT',
        can: nenhuma,
        reason: null,
      }),
    ).toEqual({ ok: false, code: 'PERMISSION_DENIED' });
  });

  it('pedido de balcão exige validar e receber juntos', () => {
    const so = (p: PermissionCode) => (q: PermissionCode) => q === p;
    for (const p of ['sample.receive', 'order.validate'] as const) {
      expect(
        resolveTransition(ORDER_MACHINE, {
          from: 'SOLICITADO',
          event: 'SAMPLE_RECEIVED',
          can: so(p),
          reason: null,
        }),
      ).toEqual({ ok: false, code: 'PERMISSION_DENIED' });
    }
  });

  it.each([null, '', '   '])('transição com motivo obrigatório recusa motivo %j', (reason) => {
    expect(
      resolveTransition(ORDER_ITEM_MACHINE, {
        from: 'AGUARDANDO_LIBERACAO',
        event: 'RETURN',
        can: todas,
        reason,
      }),
    ).toEqual({ ok: false, code: 'REASON_REQUIRED' });
  });

  it('transição sem motivo obrigatório aceita motivo ausente', () => {
    expect(
      resolveTransition(ORDER_ITEM_MACHINE, {
        from: 'EM_ANALISE',
        event: 'SUBMIT',
        can: todas,
        reason: null,
      }),
    ).toMatchObject({ ok: true });
  });

  it('a permissão é conferida antes do motivo', () => {
    expect(
      resolveTransition(ORDER_ITEM_MACHINE, {
        from: 'AGUARDANDO_LIBERACAO',
        event: 'RETURN',
        can: nenhuma,
        reason: null,
      }),
    ).toEqual({ ok: false, code: 'PERMISSION_DENIED' });
  });
});
