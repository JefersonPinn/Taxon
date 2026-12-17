import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import {
  branchOptionsQuerySchema,
  cancelOrderRequestSchema,
  clinicCreateOrderRequestSchema,
  clinicOrderListQuerySchema,
  type BranchOption,
  type BranchOptionsQuery,
  type CancelOrderRequest,
  type ClinicCreateOrderRequest,
  type ClinicOrderListQuery,
  type NamedOption,
  type OrderView,
  type Page,
  type PricedExamOption,
  type VetOption,
} from '@taxon/shared';
import { ClinicPortalAccess } from '../../../core/auth/clinic-portal.js';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import type { AuthenticatedRequest } from '../../../core/auth/request-auth.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CancelOrderUseCase } from '../application/cancel-order.use-case.js';
import { CreateOrderUseCase } from '../application/create-order.use-case.js';
import { ListOrdersUseCase } from '../application/list-orders.use-case.js';
import { ReadOrderOptionsUseCase } from '../application/read-order-options.use-case.js';
import { RenderRequisitionUseCase } from '../application/render-requisition.use-case.js';
import {
  BodyBranchResolver,
  ClinicOrderCancelResolver,
  ClinicOrderCreateAnywhere,
  ClinicOrderReadAnywhere,
  ClinicOrderReadResolver,
  QueryBranchResolver,
} from './clinic-order.resolvers.js';

const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/** Clínica da filial, já conferida pelo guard (filial do tenant e no escopo do usuário). */
async function clinicaDaFilial(
  portal: ClinicPortalAccess,
  request: AuthenticatedRequest,
  branchId: string,
): Promise<string> {
  const clinica = await portal.branchClinic(request, branchId);
  if (clinica === undefined) {
    throw new NotFoundException();
  }
  return clinica;
}

/** Pedidos pelo portal da clínica (PLANEJAMENTO §8.2, §14.2 e §15). */
@Controller('clinic/orders')
export class ClinicOrdersController {
  constructor(
    private readonly portal: ClinicPortalAccess,
    private readonly listing: ListOrdersUseCase,
    private readonly createOrder: CreateOrderUseCase,
    private readonly cancelOrder: CancelOrderUseCase,
    private readonly requisition: RenderRequisitionUseCase,
  ) {}

  @Get()
  @RequirePermission('clinic.order.read', ClinicOrderReadAnywhere)
  async list(
    @Req() request: AuthenticatedRequest,
    @Query(new ZodBodyPipe(clinicOrderListQuerySchema)) query: ClinicOrderListQuery,
  ): Promise<Page<OrderView>> {
    return await this.listing.listReach(query, this.portal.access(request, 'clinic.order.read'));
  }

  @Get(':id')
  @RequirePermission('clinic.order.read', ClinicOrderReadResolver)
  async get(@Param('id', uuid()) id: string): Promise<OrderView> {
    return await this.listing.get(id);
  }

  @Get(':id/requisition.pdf')
  @RequirePermission('clinic.order.read', ClinicOrderReadResolver)
  async requisitionPdf(@Param('id', uuid()) id: string): Promise<StreamableFile> {
    const { orderNumber, pdf } = await this.requisition.execute(id);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `inline; filename="guia-${String(orderNumber)}.pdf"`,
    });
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('clinic.order.create', BodyBranchResolver)
  async create(
    @Req() request: AuthenticatedRequest,
    @Body(new ZodBodyPipe(clinicCreateOrderRequestSchema)) body: ClinicCreateOrderRequest,
  ): Promise<OrderView> {
    const clinicId = await clinicaDaFilial(this.portal, request, body.clinicBranchId);
    return await this.createOrder.execute({ ...body, clinicId });
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermission('clinic.order.cancel', ClinicOrderCancelResolver)
  async cancel(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(cancelOrderRequestSchema)) body: CancelOrderRequest,
  ): Promise<OrderView> {
    return await this.cancelOrder.execute(id, body);
  }
}

/** Listas de apoio do portal para abrir pedido. */
@Controller('clinic')
export class ClinicOrderOptionsController {
  constructor(
    private readonly portal: ClinicPortalAccess,
    private readonly options: ReadOrderOptionsUseCase,
  ) {}

  @Get('lab-units')
  @RequirePermission('clinic.order.create', ClinicOrderCreateAnywhere)
  async labUnits(): Promise<readonly NamedOption[]> {
    return await this.options.labUnits();
  }

  @Get('branches')
  @RequirePermission('clinic.order.create', ClinicOrderCreateAnywhere)
  async branches(@Req() request: AuthenticatedRequest): Promise<readonly BranchOption[]> {
    return await this.options.reachableBranches(this.portal.access(request, 'clinic.order.create'));
  }

  @Get('vets')
  @RequirePermission('clinic.order.create', QueryBranchResolver)
  async vets(
    @Query(new ZodBodyPipe(branchOptionsQuerySchema)) query: BranchOptionsQuery,
  ): Promise<readonly VetOption[]> {
    return await this.options.vets(query.clinicBranchId);
  }

  @Get('exams')
  @RequirePermission('clinic.order.create', QueryBranchResolver)
  async exams(
    @Req() request: AuthenticatedRequest,
    @Query(new ZodBodyPipe(branchOptionsQuerySchema)) query: BranchOptionsQuery,
  ): Promise<readonly PricedExamOption[]> {
    const clinicId = await clinicaDaFilial(this.portal, request, query.clinicBranchId);
    return await this.options.pricedExams(clinicId);
  }
}
