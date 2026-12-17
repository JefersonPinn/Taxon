import { Inject, Injectable } from '@nestjs/common';
import type { MembershipProfileView } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { MembershipNotFoundError } from '../domain/errors.js';
import {
  MEMBERSHIP_PROFILE_REPOSITORY,
  type MembershipProfileRepository,
} from '../domain/ports.js';

/** Perfis atribuídos ao vínculo; vínculo inexistente no tenant dá 404. */
@Injectable()
export class ListProfileAssignmentsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(MEMBERSHIP_PROFILE_REPOSITORY) private readonly grants: MembershipProfileRepository,
  ) {}

  async execute(membershipId: string): Promise<readonly MembershipProfileView[]> {
    return await this.uow.run(async (tx) => {
      if ((await this.grants.memberType(tx, membershipId)) === undefined) {
        throw new MembershipNotFoundError();
      }
      return await this.grants.list(tx, membershipId);
    });
  }
}
