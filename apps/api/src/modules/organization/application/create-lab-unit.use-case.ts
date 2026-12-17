import { Inject, Injectable } from '@nestjs/common';
import type { CreateLabUnitRequest, LabUnitView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { LAB_UNIT_REPOSITORY, type LabUnitRepository } from '../domain/ports.js';

/** Cadastra unidade do laboratório no tenant de quem chama. */
@Injectable()
@Mutation({ entity: 'lab_unit', action: 'CREATE' })
export class CreateLabUnitUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(LAB_UNIT_REPOSITORY) private readonly units: LabUnitRepository,
  ) {}

  async execute(input: CreateLabUnitRequest): Promise<LabUnitView> {
    return await this.uow.run(async (tx, actor) => {
      const criada = await this.units.create(tx, actor.tenantId, {
        code: input.code,
        name: input.name,
        cnpj: input.cnpj ?? null,
        crmvRegistration: input.crmvRegistration ?? null,
        address: input.address ?? null,
        phone: input.phone ?? null,
        isActive: true,
      });
      const { id: entityId, ...newData } = criada;
      await this.audit.record(tx, this, { entityId, newData });
      return criada;
    });
  }
}
