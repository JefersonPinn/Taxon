import { Inject, Injectable } from '@nestjs/common';
import type { PriceItemView, SetPriceRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { PriceExamNotFoundError, PriceTableNotFoundError } from '../domain/errors.js';
import { PRICE_TABLE_REPOSITORY, type PriceTableRepository } from '../domain/ports.js';

/**
 * Preço novo do exame na tabela (RN-PRICE-01): encerra o vigente e abre o novo no mesmo
 * instante do banco, sem início retroativo. Pedidos já feitos guardam o preço congelado.
 */
@Injectable()
@Mutation({ entity: 'price_table_item', action: 'CREATE' })
export class SetPriceUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(PRICE_TABLE_REPOSITORY) private readonly tables: PriceTableRepository,
  ) {}

  async execute(priceTableId: string, input: SetPriceRequest): Promise<PriceItemView> {
    return await this.uow.run(async (tx, actor) => {
      if ((await this.tables.findForUpdate(tx, priceTableId)) === undefined) {
        throw new PriceTableNotFoundError();
      }
      if (!(await this.tables.examExists(tx, input.examId))) {
        throw new PriceExamNotFoundError();
      }
      const encerrado = await this.tables.closeCurrent(tx, priceTableId, input.examId);
      const novo = await this.tables.createItem(tx, actor.tenantId, {
        priceTableId,
        examId: input.examId,
        price: input.price,
      });
      const { id: entityId, ...newData } = novo;
      await this.audit.record(tx, this, {
        entityId,
        ...(encerrado && { oldData: { closedItemId: encerrado.id, price: encerrado.price } }),
        newData,
      });
      return novo;
    });
  }
}
