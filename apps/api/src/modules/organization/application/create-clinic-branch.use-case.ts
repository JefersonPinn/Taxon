import { Inject, Injectable } from '@nestjs/common';
import type { ClinicBranchView, CreateClinicBranchRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { ClinicNotFoundError } from '../domain/errors.js';
import {
  CLINIC_BRANCH_REPOSITORY,
  CLINIC_REPOSITORY,
  type ClinicBranchRepository,
  type ClinicRepository,
} from '../domain/ports.js';

/** Cadastra filial na clínica da rota; a clínica precisa existir no tenant. */
@Injectable()
@Mutation({ entity: 'clinic_branch', action: 'CREATE' })
export class CreateClinicBranchUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(CLINIC_REPOSITORY) private readonly clinics: ClinicRepository,
    @Inject(CLINIC_BRANCH_REPOSITORY) private readonly branches: ClinicBranchRepository,
  ) {}

  async execute(clinicId: string, input: CreateClinicBranchRequest): Promise<ClinicBranchView> {
    return await this.uow.run(async (tx, actor) => {
      if (!(await this.clinics.exists(tx, clinicId))) {
        throw new ClinicNotFoundError();
      }
      const criada = await this.branches.create(tx, actor.tenantId, clinicId, {
        name: input.name,
        cnpj: input.cnpj ?? null,
        address: input.address ?? null,
        phone: input.phone ?? null,
        email: input.email ?? null,
        headerMode: input.headerMode ?? null,
        isActive: true,
      });
      const { id: entityId, ...newData } = criada;
      await this.audit.record(tx, this, { entityId, newData });
      return criada;
    });
  }
}
