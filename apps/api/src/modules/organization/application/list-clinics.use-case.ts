import { Inject, Injectable } from '@nestjs/common';
import type { ClinicView, Page, PageQuery } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { CLINIC_REPOSITORY, type ClinicRepository } from '../domain/ports.js';

/** Clínicas do tenant, ativas e inativas. */
@Injectable()
export class ListClinicsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(CLINIC_REPOSITORY) private readonly clinics: ClinicRepository,
  ) {}

  async execute(page: PageQuery): Promise<Page<ClinicView>> {
    return await this.uow.run((tx) => this.clinics.list(tx, page));
  }
}
