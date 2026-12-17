import type { PermissionCode } from '../permissions/catalog.js';

/**
 * Máquina de estados declarativa (PLANEJAMENTO §8). Cada linha diz de onde, com qual evento,
 * para onde e com quais permissões (todas exigidas). Alternativas de permissão são linhas
 * distintas para o mesmo par (estado, evento), avaliadas na ordem da tabela.
 *
 * As guardas são nomes: quem executa a transição (o `StateMachineService` da API) as confere,
 * porque dependem de dados fora do agregado. O escopo da permissão também é do backend:
 * aqui `can` responde só se a permissão vale para o recurso em questão.
 */
export interface Transition<S extends string, E extends string, G extends string> {
  readonly from: S;
  readonly event: E;
  readonly to: S;
  readonly requires: readonly PermissionCode[];
  readonly reasonRequired: boolean;
  readonly guards: readonly G[];
}

export interface StateMachine<S extends string, E extends string, G extends string> {
  readonly states: readonly S[];
  readonly events: readonly E[];
  readonly transitions: readonly Transition<S, E, G>[];
}

export type TransitionRefusal = 'INVALID_TRANSITION' | 'PERMISSION_DENIED' | 'REASON_REQUIRED';

export type TransitionOutcome<S extends string, G extends string> =
  | { readonly ok: true; readonly to: S; readonly guards: readonly G[] }
  | { readonly ok: false; readonly code: TransitionRefusal };

export interface TransitionRequest<S extends string, E extends string> {
  readonly from: S;
  readonly event: E;
  readonly can: (permission: PermissionCode) => boolean;
  readonly reason: string | null;
}

/** Escolhe a primeira linha do par (estado, evento) cujas permissões o ator tem. */
export function resolveTransition<S extends string, E extends string, G extends string>(
  machine: StateMachine<S, E, G>,
  { from, event, can, reason }: TransitionRequest<S, E>,
): TransitionOutcome<S, G> {
  const candidatas = machine.transitions.filter((t) => t.from === from && t.event === event);
  if (candidatas.length === 0) return { ok: false, code: 'INVALID_TRANSITION' };
  const escolhida = candidatas.find((t) => t.requires.every(can));
  if (escolhida === undefined) return { ok: false, code: 'PERMISSION_DENIED' };
  if (escolhida.reasonRequired && (reason ?? '').trim() === '') {
    return { ok: false, code: 'REASON_REQUIRED' };
  }
  return { ok: true, to: escolhida.to, guards: escolhida.guards };
}
