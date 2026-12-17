import { Inject, Injectable } from '@nestjs/common';
import type { Page, PageQuery, ProfileView } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { PROFILE_REPOSITORY, type ProfileRepository } from '../domain/ports.js';

/** Perfis do tenant, ativos e inativos, com as permissões. */
@Injectable()
export class ListProfilesUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(PROFILE_REPOSITORY) private readonly profiles: ProfileRepository,
  ) {}

  async execute(page: PageQuery): Promise<Page<ProfileView>> {
    return await this.uow.run((tx) => this.profiles.list(tx, page));
  }
}
