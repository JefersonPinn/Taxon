import { Inject, Injectable } from '@nestjs/common';
import type {
  ClinicAccess,
  ClinicOrderListQuery,
  OrderListQuery,
  OrderView,
  Page,
  PageQuery,
} from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { OrderNotFoundError } from '../domain/errors.js';
import { ORDER_REPOSITORY, type OrderRepository } from '../domain/ports.js';

/** Leitura de pedidos; o escopo já foi conferido pelo guard. */
@Injectable()
export class ListOrdersUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
  ) {}

  async list(query: OrderListQuery): Promise<Page<OrderView>> {
    return await this.uow.run((tx) => this.orders.list(tx, query));
  }

  /** Listagem do portal: só os pedidos das clínicas e filiais alcançadas pelo usuário. */
  async listReach(query: ClinicOrderListQuery, reach: ClinicAccess): Promise<Page<OrderView>> {
    return await this.uow.run((tx) => this.orders.list(tx, { ...query, reach }));
  }

  /**
   * Histórico do paciente, do pedido mais novo ao mais antigo. Pelo portal, só os pedidos das
   * clínicas e filiais alcançadas pelo usuário.
   */
  async history(
    patientId: string,
    page: PageQuery,
    reach?: ClinicAccess,
  ): Promise<Page<OrderView>> {
    return await this.uow.run((tx) =>
      this.orders.list(tx, { ...page, patientId, ...(reach === undefined ? {} : { reach }) }),
    );
  }

  async get(id: string): Promise<OrderView> {
    const pedido = await this.uow.run((tx) => this.orders.find(tx, id));
    if (pedido === undefined) {
      throw new OrderNotFoundError();
    }
    return pedido;
  }
}
