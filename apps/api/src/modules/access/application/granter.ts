import type { ProfileGrant } from '@taxon/shared';
import type { RequestActor } from '../../../core/context/request-context.js';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import type { MembershipProfileRepository } from '../domain/ports.js';

/** Perfis de quem chama, lidos na mesma transação; o suporte (sem vínculo) não concede nada. */
export async function granterOf(
  repo: MembershipProfileRepository,
  tx: Transaction,
  actor: RequestActor,
): Promise<readonly ProfileGrant[]> {
  return actor.membershipId === null ? [] : await repo.grantsOf(tx, actor.membershipId);
}
