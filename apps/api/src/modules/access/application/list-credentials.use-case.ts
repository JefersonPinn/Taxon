import { Inject, Injectable } from '@nestjs/common';
import type { CredentialListQuery, CredentialView, Page } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { CREDENTIAL_REPOSITORY, type CredentialRepository } from '../domain/ports.js';

@Injectable()
export class ListCredentialsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
  ) {}

  async execute(query: CredentialListQuery): Promise<Page<CredentialView>> {
    return await this.uow.run((tx) => this.credentials.list(tx, query));
  }
}
