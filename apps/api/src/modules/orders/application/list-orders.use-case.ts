import { Inject, Injectable } from '@nestjs/common';
import type { OrderListQuery, OrderView, Page } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { OrderNotFoundError } from '../domain/errors.js';
import { ORDER_REPOSITORY, type OrderRepository } from '../domain/ports.js';

/** Leitura de pedidos pelo laboratório; o escopo já foi conferido pelo guard. */
@Injectable()
export class ListOrdersUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
  ) {}

  async list(query: OrderListQuery): Promise<Page<OrderView>> {
    return await this.uow.run((tx) => this.orders.list(tx, query));
  }

  async get(id: string): Promise<OrderView> {
    const pedido = await this.uow.run((tx) => this.orders.find(tx, id));
    if (pedido === undefined) {
      throw new OrderNotFoundError();
    }
    return pedido;
  }
}
