import { Module } from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module.js';
import { CancelOrderUseCase } from './application/cancel-order.use-case.js';
import { CreateOrderUseCase } from './application/create-order.use-case.js';
import { DiscardSampleUseCase } from './application/discard-sample.use-case.js';
import { EnterResultsUseCase } from './application/enter-results.use-case.js';
import { ReadWorksheetUseCase } from './application/read-worksheet.use-case.js';
import { ReturnItemUseCase } from './application/return-item.use-case.js';
import { ReviewResultsUseCase } from './application/review-results.use-case.js';
import { SubmitResultsUseCase } from './application/submit-results.use-case.js';
import { ListOrdersUseCase } from './application/list-orders.use-case.js';
import { ReadOrderOptionsUseCase } from './application/read-order-options.use-case.js';
import { ReadSamplesUseCase } from './application/read-samples.use-case.js';
import { ReceiveSampleAtUnitUseCase } from './application/receive-sample-at-unit.use-case.js';
import { ReceiveSamplesUseCase } from './application/receive-samples.use-case.js';
import { RejectSampleUseCase } from './application/reject-sample.use-case.js';
import { RenderRequisitionUseCase } from './application/render-requisition.use-case.js';
import { TransferSampleUseCase } from './application/transfer-sample.use-case.js';
import { ValidateOrderUseCase } from './application/validate-order.use-case.js';
import { ORDER_OPTIONS } from './domain/option-ports.js';
import { ORDER_REPOSITORY, REQUISITION_RENDERER } from './domain/ports.js';
import { RESULTS_REPOSITORY } from './domain/result-ports.js';
import { LABEL_RENDERER, SAMPLE_REPOSITORY } from './domain/sample-ports.js';
import { ThermalLabelRenderer } from './infrastructure/label.renderer.js';
import { PdfkitRequisitionRenderer } from './infrastructure/pdfkit-requisition.renderer.js';
import { PgOrderOptionsRepository } from './infrastructure/pg-order-options.repository.js';
import { PgOrderRepository } from './infrastructure/pg-order.repository.js';
import { PgResultsRepository } from './infrastructure/pg-results.repository.js';
import { PgSampleRepository } from './infrastructure/pg-sample.repository.js';
import {
  NewOrderScopeResolver,
  OrderListScopeResolver,
  OrderScopeResolver,
} from './interface/order-scope.resolvers.js';
import { CLINIC_ORDER_RESOLVERS } from './interface/clinic-order.resolvers.js';
import {
  ClinicOrderOptionsController,
  ClinicOrdersController,
} from './interface/clinic-orders.controller.js';
import { OrderItemsController } from './interface/order-items.controller.js';
import { OrderOptionsController } from './interface/order-options.controller.js';
import { OrdersController } from './interface/orders.controller.js';
import {
  ClinicPatientHistoryResolver,
  PatientHistoryController,
  PatientHistoryScopeResolver,
} from './interface/patient-history.controller.js';
import {
  OrderItemScopeResolver,
  ReceiveSamplesScopeResolver,
  RequisitionScopeResolver,
  SampleDestinationScopeResolver,
  SampleQrScopeResolver,
  SampleScopeResolver,
} from './interface/sample-scope.resolvers.js';
import { SamplesController } from './interface/samples.controller.js';

/** Pedidos, itens, amostras e bancada de resultados (PLANEJAMENTO §7.5 e §8). */
@Module({
  imports: [AuthModule],
  controllers: [
    OrdersController,
    SamplesController,
    OrderItemsController,
    PatientHistoryController,
    ClinicOrdersController,
    ClinicOrderOptionsController,
    OrderOptionsController,
  ],
  providers: [
    { provide: ORDER_REPOSITORY, useClass: PgOrderRepository },
    { provide: REQUISITION_RENDERER, useClass: PdfkitRequisitionRenderer },
    { provide: SAMPLE_REPOSITORY, useClass: PgSampleRepository },
    { provide: LABEL_RENDERER, useClass: ThermalLabelRenderer },
    { provide: RESULTS_REPOSITORY, useClass: PgResultsRepository },
    { provide: ORDER_OPTIONS, useClass: PgOrderOptionsRepository },
    ...CLINIC_ORDER_RESOLVERS,
    ReadOrderOptionsUseCase,
    OrderItemScopeResolver,
    PatientHistoryScopeResolver,
    ClinicPatientHistoryResolver,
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
    ReadWorksheetUseCase,
    EnterResultsUseCase,
    ReviewResultsUseCase,
    SubmitResultsUseCase,
    ReturnItemUseCase,
  ],
})
export class OrdersModule {}
