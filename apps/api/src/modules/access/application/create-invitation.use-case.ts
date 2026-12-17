import { Inject, Injectable } from '@nestjs/common';
import type { CreatedInvitationView, CreateInvitationRequest, PermissionCode } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import {
  TOKEN_GENERATOR,
  hashToken,
  type TokenGenerator,
} from '../../../core/crypto/token-generator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { Outbox } from '../../../core/outbox/outbox.js';
import { assertAssignable, assertGrantable } from '../domain/access-rules.js';
import {
  AlreadyMemberError,
  AssignmentProfileNotFoundError,
  AssignmentScopeNotFoundError,
  InvitationPendingError,
} from '../domain/errors.js';
import {
  INVITATION_REPOSITORY,
  MEMBER_REPOSITORY,
  MEMBERSHIP_PROFILE_REPOSITORY,
  PROFILE_REPOSITORY,
  type InvitationRepository,
  type MemberRepository,
  type MembershipProfileRepository,
  type ProfileRepository,
} from '../domain/ports.js';
import { granterOf } from './granter.js';

/**
 * Convida alguém para o laboratório com os perfis do vínculo (RN-IDN-08). O token volta só
 * nesta resposta; o banco guarda o hash e a outbox avisa o worker de e-mail (Fase 6).
 */
@Injectable()
@Mutation({ entity: 'user_invitation', action: 'CREATE' })
export class CreateInvitationUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly outbox: Outbox,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
    @Inject(INVITATION_REPOSITORY) private readonly invitations: InvitationRepository,
    @Inject(MEMBER_REPOSITORY) private readonly members: MemberRepository,
    @Inject(PROFILE_REPOSITORY) private readonly profiles: ProfileRepository,
    @Inject(MEMBERSHIP_PROFILE_REPOSITORY) private readonly grants: MembershipProfileRepository,
  ) {}

  async execute(input: CreateInvitationRequest): Promise<CreatedInvitationView> {
    return await this.uow.run(async (tx, actor) => {
      await this.invitations.lockEmail(tx, input.email);
      if (await this.members.isMember(tx, input.email)) {
        throw new AlreadyMemberError();
      }
      if (await this.invitations.hasPending(tx, input.email)) {
        throw new InvitationPendingError();
      }
      const permissoes: PermissionCode[] = [];
      for (const atribuicao of input.profiles) {
        const perfil = await this.profiles.findForUpdate(tx, atribuicao.profileId);
        if (perfil === undefined) {
          throw new AssignmentProfileNotFoundError();
        }
        assertAssignable(input.memberType, perfil, atribuicao.scopeType);
        if (!(await this.grants.scopeExists(tx, atribuicao))) {
          throw new AssignmentScopeNotFoundError();
        }
        permissoes.push(...perfil.permissions);
      }
      assertGrantable(await granterOf(this.grants, tx, actor), permissoes);

      const token = this.tokens.opaque();
      const convite = await this.invitations.create(tx, actor.tenantId, {
        email: input.email,
        memberType: input.memberType,
        profiles: input.profiles,
        tokenHash: hashToken(token),
        invitedBy: actor.userId,
      });
      // O e-mail é dado pessoal: fica fora da auditoria (PLANEJAMENTO §4.1).
      await this.audit.record(tx, this, {
        entityId: convite.id,
        newData: { memberType: convite.memberType, profiles: convite.profiles },
      });
      await this.outbox.publish(tx, actor.tenantId, {
        type: 'UserInvited',
        aggregate: 'user_invitation',
        aggregateId: convite.id,
        payload: { invitationId: convite.id },
      });
      return { ...convite, token };
    });
  }
}
