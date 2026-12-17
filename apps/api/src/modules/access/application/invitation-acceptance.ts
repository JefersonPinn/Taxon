import { Inject, Injectable } from '@nestjs/common';
import type { AcceptedInvitationView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { RequestContext } from '../../../core/context/request-context.js';
import { hashToken } from '../../../core/crypto/token-generator.js';
import { UnitOfWork, type Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import { InvitationNotFoundError, InvitationNotPendingError } from '../domain/errors.js';
import {
  INVITATION_REPOSITORY,
  MEMBER_REPOSITORY,
  MEMBERSHIP_PROFILE_REPOSITORY,
  type InvitationLookup,
  type InvitationRepository,
  type MemberRepository,
  type MembershipProfileRepository,
} from '../domain/ports.js';

/**
 * Parte comum dos dois aceites (RN-IDN-08): acha o convite pelo token e, numa transação no
 * tenant dele, cria o vínculo com os perfis do convite e o marca como aceito.
 */
@Injectable()
export class InvitationAcceptance {
  constructor(
    private readonly context: RequestContext,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(INVITATION_REPOSITORY) private readonly invitations: InvitationRepository,
    @Inject(MEMBER_REPOSITORY) private readonly members: MemberRepository,
    @Inject(MEMBERSHIP_PROFILE_REPOSITORY) private readonly grants: MembershipProfileRepository,
  ) {}

  async pending(token: string): Promise<InvitationLookup> {
    const convite = await this.invitations.findByTokenHash(hashToken(token));
    if (convite === undefined) {
      throw new InvitationNotFoundError();
    }
    if (convite.status !== 'PENDENTE') {
      throw new InvitationNotPendingError();
    }
    return convite;
  }

  /** `before` roda na transação, antes do vínculo (criar a conta, conferir o e-mail). */
  async accept(
    convite: InvitationLookup,
    userId: string,
    before: (tx: Transaction) => Promise<void>,
  ): Promise<AcceptedInvitationView> {
    const { tenantId, invitationId } = convite;
    const membershipId = this.ids.next();
    // Daqui em diante quem age é o convidado, já com o vínculo novo nesse laboratório.
    this.context.setActor({ userId, tenantId, membershipId });
    return await this.uow.run(async (tx) => {
      const atual = await this.invitations.findForUpdate(tx, invitationId);
      if (atual?.status !== 'PENDENTE') {
        throw new InvitationNotPendingError();
      }
      await before(tx);
      await this.members.createMembership(tx, tenantId, {
        id: membershipId,
        userId,
        memberType: atual.memberType,
      });
      for (const perfil of atual.profiles) {
        await this.grants.create(tx, tenantId, membershipId, perfil);
      }
      await this.invitations.markAccepted(tx, invitationId, userId);
      await this.audit.recordInvitationAcceptance(tx, invitationId, {
        userId,
        membershipId,
        memberType: atual.memberType,
        profiles: atual.profiles,
      });
      return { tenantId, membershipId };
    });
  }
}
