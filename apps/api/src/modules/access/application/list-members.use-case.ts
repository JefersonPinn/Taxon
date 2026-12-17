import { Inject, Injectable } from '@nestjs/common';
import type { MemberView, Page, PageQuery } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { MEMBER_REPOSITORY, type MemberRepository } from '../domain/ports.js';

@Injectable()
export class ListMembersUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(MEMBER_REPOSITORY) private readonly members: MemberRepository,
  ) {}

  async execute(page: PageQuery): Promise<Page<MemberView>> {
    return await this.uow.run((tx) => this.members.list(tx, page));
  }
}
