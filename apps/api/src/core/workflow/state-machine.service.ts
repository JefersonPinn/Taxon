import { ForbiddenException, Injectable } from '@nestjs/common';
import { authorize, resolveTransition, type ResourceScope, type StateMachine } from '@taxon/shared';
import { RequestContext } from '../context/request-context.js';
import { DomainError } from '../errors/domain-error.js';

export class InvalidTransitionError extends DomainError {
  constructor() {
    super('INVALID_TRANSITION', 'CONFLICT', 'Esta ação não é permitida na situação atual.');
  }
}

export class ReasonRequiredError extends DomainError {
  constructor() {
    super('REASON_REQUIRED', 'INVALID', 'Informe o motivo.');
  }
}

export interface TransitionInput<S extends string, E extends string> {
  readonly from: S;
  readonly event: E;
  /** Escopo do agregado: as permissões da linha valem só se cobrirem o recurso. */
  readonly resource: ResourceScope;
  readonly reason?: string | null;
}

/**
 * Executa as tabelas declarativas do `shared` (PLANEJAMENTO §8). Devolve o destino e as
 * guardas que o caso de uso confere com os dados que só ele tem. O status nunca muda fora
 * daqui (CLAUDE.md §6.3); a trava do agregado (`FOR UPDATE`) é do repositório.
 */
@Injectable()
export class StateMachineService {
  constructor(private readonly context: RequestContext) {}

  transition<S extends string, E extends string, G extends string>(
    machine: StateMachine<S, E, G>,
    input: TransitionInput<S, E>,
  ): { readonly to: S; readonly guards: readonly G[] } {
    const grants = this.context.current()?.actor?.grants ?? [];
    const outcome = resolveTransition(machine, {
      from: input.from,
      event: input.event,
      can: (p) => authorize(grants, p, input.resource).allowed,
      reason: input.reason ?? null,
    });
    if (outcome.ok) {
      return { to: outcome.to, guards: outcome.guards };
    }
    switch (outcome.code) {
      case 'INVALID_TRANSITION':
        throw new InvalidTransitionError();
      case 'PERMISSION_DENIED':
        throw new ForbiddenException();
      case 'REASON_REQUIRED':
        throw new ReasonRequiredError();
    }
  }
}
