import { Inject, Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { OrderNotFoundError, RequisitionNotAvailableError } from '../domain/errors.js';
import {
  ORDER_REPOSITORY,
  REQUISITION_RENDERER,
  type OrderRepository,
  type RequisitionRenderer,
} from '../domain/ports.js';

/** Guia de requisição (D5): só de pedido validado e não cancelado; gerada a cada pedido. */
@Injectable()
export class RenderRequisitionUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(REQUISITION_RENDERER) private readonly renderer: RequisitionRenderer,
  ) {}

  async execute(id: string): Promise<{ readonly orderNumber: number; readonly pdf: Buffer }> {
    const dados = await this.uow.run((tx) => this.orders.requisition(tx, id));
    if (dados === undefined) {
      throw new OrderNotFoundError();
    }
    if (!dados.validated || dados.status === 'CANCELADO') {
      throw new RequisitionNotAvailableError();
    }
    return { orderNumber: dados.orderNumber, pdf: await this.renderer.render(dados) };
  }
}
