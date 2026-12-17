import { Inject, Injectable } from '@nestjs/common';
import type { ClinicView, CreateClinicRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { CLINIC_REPOSITORY, type ClinicRepository } from '../domain/ports.js';

/** Cadastra clínica cliente no tenant de quem chama. */
@Injectable()
@Mutation({ entity: 'clinic', action: 'CREATE' })
export class CreateClinicUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(CLINIC_REPOSITORY) private readonly clinics: ClinicRepository,
  ) {}

  async execute(input: CreateClinicRequest): Promise<ClinicView> {
    return await this.uow.run(async (tx, actor) => {
      const criada = await this.clinics.create(tx, actor.tenantId, {
        legalName: input.legalName,
        tradeName: input.tradeName,
        cnpj: input.cnpj ?? null,
        billingMode: input.billingMode,
        defaultHeaderMode: input.defaultHeaderMode,
        priceTableId: null,
        isActive: true,
      });
      const { id: entityId, ...newData } = criada;
      await this.audit.record(tx, this, { entityId, newData });
      return criada;
    });
  }
}
