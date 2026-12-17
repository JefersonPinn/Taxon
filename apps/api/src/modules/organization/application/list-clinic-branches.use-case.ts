import { Inject, Injectable } from '@nestjs/common';
import type { ClinicBranchView, Page, PageQuery } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { ClinicNotFoundError } from '../domain/errors.js';
import {
  CLINIC_BRANCH_REPOSITORY,
  CLINIC_REPOSITORY,
  type ClinicBranchRepository,
  type ClinicRepository,
} from '../domain/ports.js';

/** Filiais da clínica da rota; clínica inexistente no tenant dá 404, não lista vazia. */
@Injectable()
export class ListClinicBranchesUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(CLINIC_REPOSITORY) private readonly clinics: ClinicRepository,
    @Inject(CLINIC_BRANCH_REPOSITORY) private readonly branches: ClinicBranchRepository,
  ) {}

  async execute(clinicId: string, page: PageQuery): Promise<Page<ClinicBranchView>> {
    return await this.uow.run(async (tx) => {
      if (!(await this.clinics.exists(tx, clinicId))) {
        throw new ClinicNotFoundError();
      }
      return await this.branches.list(tx, clinicId, page);
    });
  }
}
