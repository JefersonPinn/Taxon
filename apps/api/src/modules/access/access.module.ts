import { Module } from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module.js';
import { AssignProfileUseCase } from './application/assign-profile.use-case.js';
import { CreateProfileUseCase } from './application/create-profile.use-case.js';
import { ListProfileAssignmentsUseCase } from './application/list-profile-assignments.use-case.js';
import { ListProfilesUseCase } from './application/list-profiles.use-case.js';
import { RemoveProfileAssignmentUseCase } from './application/remove-profile-assignment.use-case.js';
import { ReplaceProfilePermissionsUseCase } from './application/replace-profile-permissions.use-case.js';
import { UpdateProfileUseCase } from './application/update-profile.use-case.js';
import { MEMBERSHIP_PROFILE_REPOSITORY, PROFILE_REPOSITORY } from './domain/ports.js';
import { PgMembershipProfileRepository } from './infrastructure/pg-membership-profile.repository.js';
import { PgProfileRepository } from './infrastructure/pg-profile.repository.js';
import { MembershipProfilesController } from './interface/membership-profiles.controller.js';
import { ProfilesController } from './interface/profiles.controller.js';

/** Perfis de acesso e atribuições com escopo (PLANEJAMENTO §6.2). */
@Module({
  imports: [AuthModule],
  controllers: [ProfilesController, MembershipProfilesController],
  providers: [
    { provide: PROFILE_REPOSITORY, useClass: PgProfileRepository },
    { provide: MEMBERSHIP_PROFILE_REPOSITORY, useClass: PgMembershipProfileRepository },
    ListProfilesUseCase,
    CreateProfileUseCase,
    UpdateProfileUseCase,
    ReplaceProfilePermissionsUseCase,
    ListProfileAssignmentsUseCase,
    AssignProfileUseCase,
    RemoveProfileAssignmentUseCase,
  ],
})
export class AccessModule {}
