import { Module } from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module.js';
import { AcceptInvitationAsMemberUseCase } from './application/accept-invitation-as-member.use-case.js';
import { AcceptInvitationUseCase } from './application/accept-invitation.use-case.js';
import { AssignProfileUseCase } from './application/assign-profile.use-case.js';
import { CreateCredentialUseCase } from './application/create-credential.use-case.js';
import { ListCredentialsUseCase } from './application/list-credentials.use-case.js';
import { SuspendCredentialUseCase } from './application/suspend-credential.use-case.js';
import { VerifyCredentialUseCase } from './application/verify-credential.use-case.js';
import { CreateInvitationUseCase } from './application/create-invitation.use-case.js';
import { CreateProfileUseCase } from './application/create-profile.use-case.js';
import { InvitationAcceptance } from './application/invitation-acceptance.js';
import { ListInvitationsUseCase } from './application/list-invitations.use-case.js';
import { ListMembersUseCase } from './application/list-members.use-case.js';
import { ListProfileAssignmentsUseCase } from './application/list-profile-assignments.use-case.js';
import { ListProfilesUseCase } from './application/list-profiles.use-case.js';
import { RemoveProfileAssignmentUseCase } from './application/remove-profile-assignment.use-case.js';
import { ReplaceProfilePermissionsUseCase } from './application/replace-profile-permissions.use-case.js';
import { RevokeInvitationUseCase } from './application/revoke-invitation.use-case.js';
import { UpdateMembershipStatusUseCase } from './application/update-membership-status.use-case.js';
import { UpdateProfileUseCase } from './application/update-profile.use-case.js';
import {
  CREDENTIAL_REPOSITORY,
  INVITATION_REPOSITORY,
  MEMBER_REPOSITORY,
  MEMBERSHIP_PROFILE_REPOSITORY,
  PROFILE_REPOSITORY,
} from './domain/ports.js';
import { PgCredentialRepository } from './infrastructure/pg-credential.repository.js';
import { PgInvitationRepository } from './infrastructure/pg-invitation.repository.js';
import { PgMemberRepository } from './infrastructure/pg-member.repository.js';
import { PgMembershipProfileRepository } from './infrastructure/pg-membership-profile.repository.js';
import { PgProfileRepository } from './infrastructure/pg-profile.repository.js';
import { CredentialsController } from './interface/credentials.controller.js';
import { InvitationsController } from './interface/invitations.controller.js';
import { MembershipProfilesController } from './interface/membership-profiles.controller.js';
import { ProfilesController } from './interface/profiles.controller.js';
import { UsersController } from './interface/users.controller.js';

/** Perfis, atribuições com escopo, convites e usuários do laboratório (PLANEJAMENTO §6). */
@Module({
  imports: [AuthModule],
  controllers: [
    ProfilesController,
    MembershipProfilesController,
    InvitationsController,
    UsersController,
    CredentialsController,
  ],
  providers: [
    { provide: PROFILE_REPOSITORY, useClass: PgProfileRepository },
    { provide: MEMBERSHIP_PROFILE_REPOSITORY, useClass: PgMembershipProfileRepository },
    { provide: INVITATION_REPOSITORY, useClass: PgInvitationRepository },
    { provide: MEMBER_REPOSITORY, useClass: PgMemberRepository },
    { provide: CREDENTIAL_REPOSITORY, useClass: PgCredentialRepository },
    ListProfilesUseCase,
    CreateProfileUseCase,
    UpdateProfileUseCase,
    ReplaceProfilePermissionsUseCase,
    ListProfileAssignmentsUseCase,
    AssignProfileUseCase,
    RemoveProfileAssignmentUseCase,
    InvitationAcceptance,
    ListInvitationsUseCase,
    CreateInvitationUseCase,
    RevokeInvitationUseCase,
    AcceptInvitationUseCase,
    AcceptInvitationAsMemberUseCase,
    ListMembersUseCase,
    UpdateMembershipStatusUseCase,
    ListCredentialsUseCase,
    CreateCredentialUseCase,
    VerifyCredentialUseCase,
    SuspendCredentialUseCase,
  ],
})
export class AccessModule {}
