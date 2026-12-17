import { Inject, Injectable } from '@nestjs/common';
import type { InvitationView, Page, PageQuery } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { INVITATION_REPOSITORY, type InvitationRepository } from '../domain/ports.js';

@Injectable()
export class ListInvitationsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(INVITATION_REPOSITORY) private readonly invitations: InvitationRepository,
  ) {}

  async execute(page: PageQuery): Promise<Page<InvitationView>> {
    return await this.uow.run((tx) => this.invitations.list(tx, page));
  }
}
