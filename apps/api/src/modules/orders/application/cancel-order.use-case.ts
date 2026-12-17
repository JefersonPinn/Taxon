import { Inject, Injectable } from '@nestjs/common';
import {
  deriveOrderStatus,
  ORDER_ITEM_MACHINE,
  ORDER_MACHINE,
  type CancelOrderRequest,
  type OrderItemStatus,
  type OrderView,
} from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { Outbox } from '../../../core/outbox/outbox.js';
import {
  InvalidTransitionError,
  StateMachineService,
} from '../../../core/workflow/state-machine.service.js';
import { OrderNotFoundError } from '../domain/errors.js';
import { orderScope } from '../domain/order-scope.js';
import { ORDER_REPOSITORY, type OrderRepository } from '../domain/ports.js';

const FECHADOS: readonly OrderItemStatus[] = ['LIBERADO', 'CANCELADO'];
const ANTES_DO_RECEBIMENTO = ['SOLICITADO', 'AGUARDANDO_COLETA'];

/**
 * Cancela o pedido (RN-ORD-08): cancela os itens abertos pela máquina do item, com o mesmo
 * motivo. Antes do recebimento o pedido fica CANCELADO; em análise, o status sai dos itens e,
 * se algum já foi liberado, o pedido termina CONCLUIDO.
 */
@Injectable()
@Mutation({ entity: 'exam_order', action: 'CANCEL' })
export class CancelOrderUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly outbox: Outbox,
    private readonly machine: StateMachineService,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
  ) {}

  async execute(id: string, { reason }: CancelOrderRequest): Promise<OrderView> {
    return await this.uow.run(async (tx, actor) => {
      const pedido = await this.orders.lock(tx, id);
      if (pedido === undefined) {
        throw new OrderNotFoundError();
      }
      const resource = orderScope(pedido);
      this.machine.transition(ORDER_MACHINE, {
        from: pedido.status,
        event: 'CANCEL',
        resource,
        reason,
      });
      const recebido = !ANTES_DO_RECEBIMENTO.includes(pedido.status);
      const abertos = pedido.items.filter((i) => !FECHADOS.includes(i.status));
      for (const item of abertos) {
        const { guards } = this.machine.transition(ORDER_ITEM_MACHINE, {
          from: item.status,
          event: 'CANCEL',
          resource,
          reason,
        });
        if (guards.includes('ORDER_NOT_RECEIVED') && recebido) {
          throw new InvalidTransitionError();
        }
      }
      await this.orders.cancelItems(
        tx,
        abertos.map((i) => i.id),
        reason,
      );
      const final = recebido
        ? deriveOrderStatus(
            pedido.items.map((i) => (FECHADOS.includes(i.status) ? i.status : 'CANCELADO')),
          )
        : 'CANCELADO';
      if (final === 'CANCELADO') {
        await this.orders.cancel(tx, id, actor.userId, reason);
      } else {
        await this.orders.updateStatus(tx, id, final);
      }
      await this.outbox.publish(tx, actor.tenantId, {
        type: 'OrderCancelled',
        aggregate: 'exam_order',
        aggregateId: id,
        payload: { orderId: id, clinicBranchId: pedido.clinicBranchId },
      });
      await this.audit.record(tx, this, {
        entityId: id,
        reason,
        oldData: { status: pedido.status },
        newData: { status: final, cancelledItemIds: abertos.map((i) => i.id) },
      });
      const atualizado = await this.orders.find(tx, id);
      if (atualizado === undefined) {
        throw new OrderNotFoundError();
      }
      return atualizado;
    });
  }
}
