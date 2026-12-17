import { Inject, Injectable } from '@nestjs/common';
import type { ClinicBranchView, UpdateClinicBranchRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { ClinicBranchNotFoundError } from '../domain/errors.js';
import { CLINIC_BRANCH_REPOSITORY, type ClinicBranchRepository } from '../domain/ports.js';

/** Altera ou desativa filial; a clínica dona não muda. */
@Injectable()
@Mutation({ entity: 'clinic_branch', action: 'UPDATE' })
export class UpdateClinicBranchUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(CLINIC_BRANCH_REPOSITORY) private readonly branches: ClinicBranchRepository,
  ) {}

  async execute(
    clinicId: string,
    id: string,
    changes: UpdateClinicBranchRequest,
  ): Promise<ClinicBranchView> {
    return await this.uow.run(async (tx) => {
      const atual = await this.branches.findForUpdate(tx, clinicId, id);
      if (atual === undefined) {
        throw new ClinicBranchNotFoundError();
      }
      const atualizada = await this.branches.update(tx, id, {
        name: changes.name ?? atual.name,
        cnpj: changes.cnpj === undefined ? atual.cnpj : changes.cnpj,
        address: changes.address === undefined ? atual.address : changes.address,
        phone: changes.phone === undefined ? atual.phone : changes.phone,
        email: changes.email === undefined ? atual.email : changes.email,
        headerMode: changes.headerMode === undefined ? atual.headerMode : changes.headerMode,
        isActive: changes.isActive ?? atual.isActive,
      });
      const campos = Object.keys(changes) as (keyof UpdateClinicBranchRequest)[];
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: Object.fromEntries(campos.map((c) => [c, atual[c]])),
        newData: Object.fromEntries(campos.map((c) => [c, atualizada[c]])),
      });
      return atualizada;
    });
  }
}
