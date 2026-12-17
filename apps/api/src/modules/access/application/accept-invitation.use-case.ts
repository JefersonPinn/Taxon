import { Inject, Injectable } from '@nestjs/common';
import type { AcceptedInvitationView, AcceptInvitationRequest } from '@taxon/shared';
import { PasswordHasher } from '../../../core/auth/password-hasher.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import { AccountExistsError } from '../domain/errors.js';
import { MEMBER_REPOSITORY, type MemberRepository } from '../domain/ports.js';
import { InvitationAcceptance } from './invitation-acceptance.js';

/** Aceite por quem ainda não tem conta: cria a conta global e o vínculo (RN-IDN-08). */
@Injectable()
export class AcceptInvitationUseCase {
  constructor(
    private readonly acceptance: InvitationAcceptance,
    private readonly hasher: PasswordHasher,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(MEMBER_REPOSITORY) private readonly members: MemberRepository,
  ) {}

  async execute(input: AcceptInvitationRequest): Promise<AcceptedInvitationView> {
    const convite = await this.acceptance.pending(input.token);
    const userId = this.ids.next();
    const passwordHash = await this.hasher.hash(input.password);
    return await this.acceptance.accept(convite, userId, async (tx) => {
      if ((await this.members.userIdByEmail(tx, convite.email)) !== undefined) {
        throw new AccountExistsError();
      }
      await this.members.createUser(tx, {
        id: userId,
        email: convite.email,
        name: input.name,
        passwordHash,
      });
    });
  }
}
