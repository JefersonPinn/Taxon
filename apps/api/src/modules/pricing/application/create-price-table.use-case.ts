import { Inject, Injectable } from '@nestjs/common';
import type { CreatePriceTableRequest, PriceTableView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { PRICE_TABLE_REPOSITORY, type PriceTableRepository } from '../domain/ports.js';

/** Cria tabela de preço; como padrão, desmarca a anterior (RN-PRICE-02). */
@Injectable()
@Mutation({ entity: 'price_table', action: 'CREATE' })
export class CreatePriceTableUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(PRICE_TABLE_REPOSITORY) private readonly tables: PriceTableRepository,
  ) {}

  async execute(input: CreatePriceTableRequest): Promise<PriceTableView> {
    return await this.uow.run(async (tx, actor) => {
      const criada = await this.tables.create(tx, actor.tenantId, input.name);
      const anterior = input.isDefault ? await this.tables.makeDefault(tx, criada.id) : null;
      const tabela = { ...criada, isDefault: input.isDefault };
      await this.audit.record(tx, this, {
        entityId: tabela.id,
        newData: { name: tabela.name, isDefault: tabela.isDefault, previousDefaultId: anterior },
      });
      return tabela;
    });
  }
}
