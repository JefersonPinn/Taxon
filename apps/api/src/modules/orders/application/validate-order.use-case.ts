import { Inject, Injectable } from '@nestjs/common';
import { ORDER_MACHINE, type OrderView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { Outbox } from '../../../core/outbox/outbox.js';
import { StateMachineService } from '../../../core/workflow/state-machine.service.js';
import { OrderNotFoundError } from '../domain/errors.js';
import { orderScope } from '../domain/order-scope.js';
import { ORDER_REPOSITORY, type OrderRepository } from '../domain/ports.js';

/** SOLICITADO → AGUARDANDO_COLETA (RN-ORD-05): libera a guia e avisa a filial pelo outbox. */
@Injectable()
@Mutation({ entity: 'exam_order', action: 'VALIDATE' })
export class ValidateOrderUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly outbox: Outbox,
    private readonly machine: StateMachineService,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
  ) {}

  async execute(id: string): Promise<OrderView> {
    return await this.uow.run(async (tx, actor) => {
      const pedido = await this.orders.lock(tx, id);
      if (pedido === undefined) {
        throw new OrderNotFoundError();
      }
      const { to } = this.machine.transition(ORDER_MACHINE, {
        from: pedido.status,
        event: 'VALIDATE',
        resource: orderScope(pedido),
      });
      await this.orders.markValidated(tx, id, actor.userId);
      await this.outbox.publish(tx, actor.tenantId, {
        type: 'OrderValidated',
        aggregate: 'exam_order',
        aggregateId: id,
        payload: { orderId: id, clinicBranchId: pedido.clinicBranchId },
      });
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: { status: pedido.status },
        newData: { status: to },
      });
      return await this.load(tx, id);
    });
  }

  private async load(tx: Parameters<OrderRepository['find']>[0], id: string): Promise<OrderView> {
    const pedido = await this.orders.find(tx, id);
    if (pedido === undefined) {
      throw new OrderNotFoundError();
    }
    return pedido;
  }
}
