import { Inject, Injectable } from '@nestjs/common';
import type { PriceTableView, UpdatePriceTableRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { PriceTableNotFoundError } from '../domain/errors.js';
import { PRICE_TABLE_REPOSITORY, type PriceTableRepository } from '../domain/ports.js';

/** Renomeia ou marca/desmarca como padrão (RN-PRICE-02). */
@Injectable()
@Mutation({ entity: 'price_table', action: 'UPDATE' })
export class UpdatePriceTableUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(PRICE_TABLE_REPOSITORY) private readonly tables: PriceTableRepository,
  ) {}

  async execute(id: string, changes: UpdatePriceTableRequest): Promise<PriceTableView> {
    return await this.uow.run(async (tx) => {
      const atual = await this.tables.findForUpdate(tx, id);
      if (atual === undefined) {
        throw new PriceTableNotFoundError();
      }
      let tabela =
        changes.name === undefined ? atual : await this.tables.rename(tx, id, changes.name);
      let anterior: string | null = null;
      if (changes.isDefault === true && !atual.isDefault) {
        anterior = await this.tables.makeDefault(tx, id);
      } else if (changes.isDefault === false && atual.isDefault) {
        await this.tables.unsetDefault(tx, id);
      }
      tabela = { ...tabela, isDefault: changes.isDefault ?? atual.isDefault };
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: { name: atual.name, isDefault: atual.isDefault },
        newData: { name: tabela.name, isDefault: tabela.isDefault, previousDefaultId: anterior },
      });
      return tabela;
    });
  }
}
