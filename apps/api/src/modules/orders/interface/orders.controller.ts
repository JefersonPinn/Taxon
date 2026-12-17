import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  cancelOrderRequestSchema,
  createOrderRequestSchema,
  orderListQuerySchema,
  type CancelOrderRequest,
  type CreateOrderRequest,
  type OrderListQuery,
  type OrderView,
  type Page,
} from '@taxon/shared';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CancelOrderUseCase } from '../application/cancel-order.use-case.js';
import { CreateOrderUseCase } from '../application/create-order.use-case.js';
import { ListOrdersUseCase } from '../application/list-orders.use-case.js';
import { RenderRequisitionUseCase } from '../application/render-requisition.use-case.js';
import { ValidateOrderUseCase } from '../application/validate-order.use-case.js';
import {
  NewOrderScopeResolver,
  OrderListScopeResolver,
  OrderScopeResolver,
} from './order-scope.resolvers.js';

/** Id malformado responde como inexistente: 404, sem diferenciar. */
const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/** Pedidos pelo laboratório (PLANEJAMENTO §8.2 e §15). O portal da clínica tem rotas próprias. */
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly listing: ListOrdersUseCase,
    private readonly createOrder: CreateOrderUseCase,
    private readonly validateOrder: ValidateOrderUseCase,
    private readonly cancelOrder: CancelOrderUseCase,
    private readonly requisition: RenderRequisitionUseCase,
  ) {}

  @Get()
  @RequirePermission('order.read', OrderListScopeResolver)
  async list(
    @Query(new ZodBodyPipe(orderListQuerySchema)) query: OrderListQuery,
  ): Promise<Page<OrderView>> {
    return await this.listing.list(query);
  }

  @Get(':id')
  @RequirePermission('order.read', OrderScopeResolver)
  async get(@Param('id', uuid()) id: string): Promise<OrderView> {
    return await this.listing.get(id);
  }

  @Get(':id/requisition.pdf')
  @RequirePermission('order.read', OrderScopeResolver)
  async requisitionPdf(@Param('id', uuid()) id: string): Promise<StreamableFile> {
    const { orderNumber, pdf } = await this.requisition.execute(id);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `inline; filename="guia-${String(orderNumber)}.pdf"`,
    });
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('order.create', NewOrderScopeResolver)
  async create(
    @Body(new ZodBodyPipe(createOrderRequestSchema)) body: CreateOrderRequest,
  ): Promise<OrderView> {
    return await this.createOrder.execute(body);
  }

  @Post(':id/validate')
  @HttpCode(200)
  @RequirePermission('order.validate', OrderScopeResolver)
  async validate(@Param('id', uuid()) id: string): Promise<OrderView> {
    return await this.validateOrder.execute(id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermission('order.cancel', OrderScopeResolver)
  async cancel(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(cancelOrderRequestSchema)) body: CancelOrderRequest,
  ): Promise<OrderView> {
    return await this.cancelOrder.execute(id, body);
  }
}
