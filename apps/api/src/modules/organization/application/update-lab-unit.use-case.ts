import { Inject, Injectable } from '@nestjs/common';
import type { LabUnitView, UpdateLabUnitRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { LabUnitNotFoundError } from '../domain/errors.js';
import { LAB_UNIT_REPOSITORY, type LabUnitRepository } from '../domain/ports.js';

/** Altera ou desativa unidade; o código não muda e não há exclusão. */
@Injectable()
@Mutation({ entity: 'lab_unit', action: 'UPDATE' })
export class UpdateLabUnitUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(LAB_UNIT_REPOSITORY) private readonly units: LabUnitRepository,
  ) {}

  async execute(id: string, changes: UpdateLabUnitRequest): Promise<LabUnitView> {
    return await this.uow.run(async (tx) => {
      const atual = await this.units.findForUpdate(tx, id);
      if (atual === undefined) {
        throw new LabUnitNotFoundError();
      }
      const atualizada = await this.units.update(tx, id, {
        name: changes.name ?? atual.name,
        cnpj: changes.cnpj === undefined ? atual.cnpj : changes.cnpj,
        crmvRegistration:
          changes.crmvRegistration === undefined
            ? atual.crmvRegistration
            : changes.crmvRegistration,
        address: changes.address === undefined ? atual.address : changes.address,
        phone: changes.phone === undefined ? atual.phone : changes.phone,
        isActive: changes.isActive ?? atual.isActive,
      });
      const campos = Object.keys(changes) as (keyof UpdateLabUnitRequest)[];
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: Object.fromEntries(campos.map((c) => [c, atual[c]])),
        newData: Object.fromEntries(campos.map((c) => [c, atualizada[c]])),
      });
      return atualizada;
    });
  }
}
