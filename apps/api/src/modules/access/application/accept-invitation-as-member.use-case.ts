import { Inject, Injectable } from '@nestjs/common';
import type { AcceptedInvitationView, AcceptInvitationAsMemberRequest } from '@taxon/shared';
import { RequestContext } from '../../../core/context/request-context.js';
import { InvitationEmailMismatchError } from '../domain/errors.js';
import { MEMBER_REPOSITORY, type MemberRepository } from '../domain/ports.js';
import { InvitationAcceptance } from './invitation-acceptance.js';

/** Aceite por quem já tem conta, logado com o e-mail do convite: só ganha o vínculo. */
@Injectable()
export class AcceptInvitationAsMemberUseCase {
  constructor(
    private readonly context: RequestContext,
    private readonly acceptance: InvitationAcceptance,
    @Inject(MEMBER_REPOSITORY) private readonly members: MemberRepository,
  ) {}

  async execute(input: AcceptInvitationAsMemberRequest): Promise<AcceptedInvitationView> {
    const userId = this.context.current()?.actor?.userId;
    if (userId === undefined) {
      throw new Error('aceite como membro fora de uma requisição autenticada');
    }
    const convite = await this.acceptance.pending(input.token);
    return await this.acceptance.accept(convite, userId, async (tx) => {
      const email = await this.members.emailOf(tx, userId);
      if (email?.toLowerCase() !== convite.email.toLowerCase()) {
        throw new InvitationEmailMismatchError();
      }
    });
  }
}
