import { Inject, Injectable } from '@nestjs/common';
import { ORDER_ITEM_MACHINE, type ReturnItemRequest, type WorksheetView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { StateMachineService } from '../../../core/workflow/state-machine.service.js';
import { orderScope } from '../domain/order-scope.js';
import { RESULTS_REPOSITORY, type ResultsRepository } from '../domain/result-ports.js';
import { itemOrNotFound, worksheetView } from './worksheet.js';

/** AGUARDANDO_LIBERACAO → EM_ANALISE com motivo (RN-ITEM-05): a bancada volta a editar. */
@Injectable()
@Mutation({ entity: 'exam_order_item', action: 'RETURN' })
export class ReturnItemUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly machine: StateMachineService,
    @Inject(RESULTS_REPOSITORY) private readonly repo: ResultsRepository,
  ) {}

  async execute(itemId: string, { reason }: ReturnItemRequest): Promise<WorksheetView> {
    return await this.uow.run(async (tx) => {
      const item = await itemOrNotFound(this.repo, tx, itemId, true);
      const { to } = this.machine.transition(ORDER_ITEM_MACHINE, {
        from: item.status,
        event: 'RETURN',
        resource: orderScope(item),
        reason,
      });
      await this.repo.setStatus(tx, itemId, to);
      await this.audit.record(tx, this, {
        entityId: itemId,
        reason,
        oldData: { status: item.status },
        newData: { status: to },
      });
      return await worksheetView(this.repo, tx, itemId);
    });
  }
}
