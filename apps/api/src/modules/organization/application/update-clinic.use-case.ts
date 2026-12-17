import { Inject, Injectable } from '@nestjs/common';
import type { ClinicView, UpdateClinicRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { ClinicNotFoundError } from '../domain/errors.js';
import { CLINIC_REPOSITORY, type ClinicRepository } from '../domain/ports.js';

/** Altera ou desativa clínica; desativar não mexe nas filiais. */
@Injectable()
@Mutation({ entity: 'clinic', action: 'UPDATE' })
export class UpdateClinicUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(CLINIC_REPOSITORY) private readonly clinics: ClinicRepository,
  ) {}

  async execute(id: string, changes: UpdateClinicRequest): Promise<ClinicView> {
    return await this.uow.run(async (tx) => {
      const atual = await this.clinics.findForUpdate(tx, id);
      if (atual === undefined) {
        throw new ClinicNotFoundError();
      }
      const atualizada = await this.clinics.update(tx, id, {
        legalName: changes.legalName ?? atual.legalName,
        tradeName: changes.tradeName ?? atual.tradeName,
        cnpj: changes.cnpj === undefined ? atual.cnpj : changes.cnpj,
        billingMode: changes.billingMode ?? atual.billingMode,
        defaultHeaderMode: changes.defaultHeaderMode ?? atual.defaultHeaderMode,
        priceTableId:
          changes.priceTableId === undefined ? atual.priceTableId : changes.priceTableId,
        isActive: changes.isActive ?? atual.isActive,
      });
      const campos = Object.keys(changes) as (keyof UpdateClinicRequest)[];
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: Object.fromEntries(campos.map((c) => [c, atual[c]])),
        newData: Object.fromEntries(campos.map((c) => [c, atualizada[c]])),
      });
      return atualizada;
    });
  }
}
