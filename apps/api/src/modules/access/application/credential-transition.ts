import { nextCredentialStatus, type CredentialAction } from '@taxon/shared';
import type { RequestActor } from '../../../core/context/request-context.js';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import {
  CredentialInvalidTransitionError,
  CredentialNotFoundError,
  OwnCredentialLockedError,
} from '../domain/errors.js';
import type { CredentialRepository, LockedCredential } from '../domain/ports.js';

/**
 * Trava a credencial e confere a transição (RN-PRM-12): ninguém verifica nem suspende a
 * própria, e o ciclo vem da tabela de `@taxon/shared`.
 */
export async function lockForTransition(
  repo: CredentialRepository,
  tx: Transaction,
  actor: RequestActor,
  id: string,
  action: CredentialAction,
): Promise<LockedCredential> {
  const credencial = await repo.findForUpdate(tx, id);
  if (credencial === undefined) {
    throw new CredentialNotFoundError();
  }
  if (credencial.view.userId === actor.userId) {
    throw new OwnCredentialLockedError();
  }
  if (nextCredentialStatus(credencial.storedStatus, action) === null) {
    throw new CredentialInvalidTransitionError();
  }
  return credencial;
}
