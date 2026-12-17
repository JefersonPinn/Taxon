import { Module } from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module.js';
import { CancelOrderUseCase } from './application/cancel-order.use-case.js';
import { CreateOrderUseCase } from './application/create-order.use-case.js';
import { DiscardSampleUseCase } from './application/discard-sample.use-case.js';
import { ListOrdersUseCase } from './application/list-orders.use-case.js';
import { ReadSamplesUseCase } from './application/read-samples.use-case.js';
import { ReceiveSampleAtUnitUseCase } from './application/receive-sample-at-unit.use-case.js';
import { ReceiveSamplesUseCase } from './application/receive-samples.use-case.js';
import { RejectSampleUseCase } from './application/reject-sample.use-case.js';
import { RenderRequisitionUseCase } from './application/render-requisition.use-case.js';
import { TransferSampleUseCase } from './application/transfer-sample.use-case.js';
import { ValidateOrderUseCase } from './application/validate-order.use-case.js';
import { ORDER_REPOSITORY, REQUISITION_RENDERER } from './domain/ports.js';
import { LABEL_RENDERER, SAMPLE_REPOSITORY } from './domain/sample-ports.js';
import { ThermalLabelRenderer } from './infrastructure/label.renderer.js';
import { PdfkitRequisitionRenderer } from './infrastructure/pdfkit-requisition.renderer.js';
import { PgOrderRepository } from './infrastructure/pg-order.repository.js';
import { PgSampleRepository } from './infrastructure/pg-sample.repository.js';
import {
  NewOrderScopeResolver,
  OrderListScopeResolver,
  OrderScopeResolver,
} from './interface/order-scope.resolvers.js';
import { OrdersController } from './interface/orders.controller.js';
import {
  ReceiveSamplesScopeResolver,
  RequisitionScopeResolver,
  SampleDestinationScopeResolver,
  SampleQrScopeResolver,
  SampleScopeResolver,
} from './interface/sample-scope.resolvers.js';
import { SamplesController } from './interface/samples.controller.js';

/** Pedidos, itens e amostras (PLANEJAMENTO §7.5, §8.2 e §8.3). */
@Module({
  imports: [AuthModule],
  controllers: [OrdersController, SamplesController],
  providers: [
    { provide: ORDER_REPOSITORY, useClass: PgOrderRepository },
    { provide: REQUISITION_RENDERER, useClass: PdfkitRequisitionRenderer },
    { provide: SAMPLE_REPOSITORY, useClass: PgSampleRepository },
    { provide: LABEL_RENDERER, useClass: ThermalLabelRenderer },
    NewOrderScopeResolver,
    OrderListScopeResolver,
    OrderScopeResolver,
    RequisitionScopeResolver,
    ReceiveSamplesScopeResolver,
    SampleScopeResolver,
    SampleDestinationScopeResolver,
    SampleQrScopeResolver,
    ListOrdersUseCase,
    CreateOrderUseCase,
    ValidateOrderUseCase,
    CancelOrderUseCase,
    RenderRequisitionUseCase,
    ReadSamplesUseCase,
    ReceiveSamplesUseCase,
    TransferSampleUseCase,
    ReceiveSampleAtUnitUseCase,
    RejectSampleUseCase,
    DiscardSampleUseCase,
  ],
})
export class OrdersModule {}
