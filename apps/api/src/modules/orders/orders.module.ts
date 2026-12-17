import { Module } from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module.js';
import { CancelOrderUseCase } from './application/cancel-order.use-case.js';
import { CreateOrderUseCase } from './application/create-order.use-case.js';
import { ListOrdersUseCase } from './application/list-orders.use-case.js';
import { RenderRequisitionUseCase } from './application/render-requisition.use-case.js';
import { ValidateOrderUseCase } from './application/validate-order.use-case.js';
import { ORDER_REPOSITORY, REQUISITION_RENDERER } from './domain/ports.js';
import { PdfkitRequisitionRenderer } from './infrastructure/pdfkit-requisition.renderer.js';
import { PgOrderRepository } from './infrastructure/pg-order.repository.js';
import {
  NewOrderScopeResolver,
  OrderListScopeResolver,
  OrderScopeResolver,
} from './interface/order-scope.resolvers.js';
import { OrdersController } from './interface/orders.controller.js';

/** Pedidos e itens (PLANEJAMENTO §7.5 e §8.2). */
@Module({
  imports: [AuthModule],
  controllers: [OrdersController],
  providers: [
    { provide: ORDER_REPOSITORY, useClass: PgOrderRepository },
    { provide: REQUISITION_RENDERER, useClass: PdfkitRequisitionRenderer },
    NewOrderScopeResolver,
    OrderListScopeResolver,
    OrderScopeResolver,
    ListOrdersUseCase,
    CreateOrderUseCase,
    ValidateOrderUseCase,
    CancelOrderUseCase,
    RenderRequisitionUseCase,
  ],
})
export class OrdersModule {}
