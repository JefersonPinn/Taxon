import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ORDER_ITEM_STATUSES, type OrderItemStatus } from '../domain/enums.js';
import { deriveOrderStatus } from './derive-order-status.js';
import { ORDER_ITEM_EVENTS, ORDER_ITEM_MACHINE } from './order-item-machine.js';
import { ORDER_MACHINE } from './order-machine.js';
import { SAMPLE_MACHINE } from './sample-machine.js';
import { resolveTransition, type StateMachine } from './state-machine.js';

const todas = () => true;
const MOTIVO = 'Motivo informado pelo usuário';

/** Aplica uma sequência de eventos com todas as permissões; eventos inválidos não mudam nada. */
function percorrer<S extends string, E extends string, G extends string>(
  maquina: StateMachine<S, E, G>,
  inicio: S,
  eventos: readonly E[],
): S[] {
  const visitados = [inicio];
  let atual = inicio;
  for (const event of eventos) {
    const r = resolveTransition(maquina, { from: atual, event, can: todas, reason: MOTIVO });
    if (r.ok) atual = r.to;
    visitados.push(atual);
  }
  return visitados;
}

const eventosDe = <E extends string>(m: StateMachine<string, E, string>) =>
  fc.array(fc.constantFrom(...m.events), { maxLength: 40 });

describe('máquinas de estado: sequências aleatórias de comandos', () => {
  it('nenhuma sequência leva a estado fora do grafo', () => {
    for (const [maquina, inicio] of [
      [ORDER_ITEM_MACHINE, 'PENDENTE'],
      [ORDER_MACHINE, 'SOLICITADO'],
      [SAMPLE_MACHINE, 'RECEBIDA'],
    ] as const) {
      fc.assert(
        fc.property(eventosDe(maquina as StateMachine<string, string, string>), (eventos) => {
          const visitados = percorrer(
            maquina as StateMachine<string, string, string>,
            inicio,
            eventos,
          );
          for (const s of visitados) expect(maquina.states).toContain(s);
        }),
      );
    }
  });

  it('item LIBERADO nunca volta a um estado anterior', () => {
    fc.assert(
      fc.property(eventosDe(ORDER_ITEM_MACHINE), (eventos) => {
        const visitados = percorrer(ORDER_ITEM_MACHINE, 'PENDENTE', eventos);
        const liberou = visitados.indexOf('LIBERADO');
        const aposLiberacao = liberou < 0 ? [] : visitados.slice(liberou);
        expect(aposLiberacao.every((s) => s === 'LIBERADO')).toBe(true);
      }),
    );
  });

  it('CANCELADO, REJEITADA e DESCARTADA são terminais', () => {
    const terminais = [
      [ORDER_ITEM_MACHINE, 'CANCELADO'],
      [ORDER_MACHINE, 'CANCELADO'],
      [ORDER_MACHINE, 'CONCLUIDO'],
      [SAMPLE_MACHINE, 'REJEITADA'],
      [SAMPLE_MACHINE, 'DESCARTADA'],
    ] as const;
    for (const [maquina, estado] of terminais) {
      expect(maquina.transitions.filter((t) => t.from === estado)).toEqual([]);
    }
  });

  it('o status do pedido é sempre o derivado dos itens, quaisquer que sejam os eventos', () => {
    const itens = fc.array(eventosDe(ORDER_ITEM_MACHINE), { minLength: 1, maxLength: 5 });
    fc.assert(
      fc.property(itens, (porItem) => {
        const finais = porItem.map((eventos) =>
          percorrer(ORDER_ITEM_MACHINE, 'PENDENTE', eventos).at(-1),
        );
        const estados = finais.filter((s): s is OrderItemStatus => s !== undefined);
        const pedido = deriveOrderStatus(estados);

        const fechados = estados.every((s) => s === 'LIBERADO' || s === 'CANCELADO');
        expect(pedido === 'CONCLUIDO').toBe(fechados && estados.includes('LIBERADO'));
        expect(pedido === 'CANCELADO').toBe(estados.every((s) => s === 'CANCELADO'));
        expect(pedido === 'EM_ANALISE').toBe(!fechados);
      }),
    );
  });

  it('todo estado do item é alcançável a partir de PENDENTE', () => {
    const alcancados = new Set<OrderItemStatus>(['PENDENTE']);
    let mudou = true;
    while (mudou) {
      mudou = false;
      for (const t of ORDER_ITEM_MACHINE.transitions) {
        if (alcancados.has(t.from) && !alcancados.has(t.to)) {
          alcancados.add(t.to);
          mudou = true;
        }
      }
    }
    expect([...alcancados].sort()).toEqual([...ORDER_ITEM_STATUSES].sort());
    expect(ORDER_ITEM_EVENTS.length).toBeGreaterThan(0);
  });
});
