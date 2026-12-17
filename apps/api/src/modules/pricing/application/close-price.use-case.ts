import { Inject, Injectable } from '@nestjs/common';
import type { PriceItemView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { PriceItemClosedError, PriceItemNotFoundError } from '../domain/errors.js';
import { PRICE_TABLE_REPOSITORY, type PriceTableRepository } from '../domain/ports.js';

/** Tira o exame da tabela encerrando a vigência; o histórico fica (RN-PRICE-01). */
@Injectable()
@Mutation({ entity: 'price_table_item', action: 'CLOSE' })
export class ClosePriceUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(PRICE_TABLE_REPOSITORY) private readonly tables: PriceTableRepository,
  ) {}

  async execute(priceTableId: string, id: string): Promise<PriceItemView> {
    return await this.uow.run(async (tx) => {
      const atual = await this.tables.findItemForUpdate(tx, priceTableId, id);
      if (atual === undefined) {
        throw new PriceItemNotFoundError();
      }
      if (atual.validTo !== null) {
        throw new PriceItemClosedError();
      }
      const encerrado = await this.tables.closeItem(tx, id);
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: { validTo: atual.validTo },
        newData: { validTo: encerrado.validTo },
      });
      return encerrado;
    });
  }
}
