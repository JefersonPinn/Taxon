import {
  Controller,
  Get,
  HttpStatus,
  Injectable,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
} from '@nestjs/common';
import {
  pageQuerySchema,
  type OrderView,
  type Page,
  type PageQuery,
  type ResourceScope,
} from '@taxon/shared';
import { ClinicPortalAccess, clinicOwnedResolver } from '../../../core/auth/clinic-portal.js';
import {
  RequirePermission,
  type ResourceResolver,
} from '../../../core/auth/permission.decorators.js';
import type { AuthenticatedRequest } from '../../../core/auth/request-auth.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { ListOrdersUseCase } from '../application/list-orders.use-case.js';

const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/** Pelo lab, o histórico vale no tenant (como as rotas de paciente); paciente inexistente é 404. */
@Injectable()
export class PatientHistoryScopeResolver implements ResourceResolver {
  constructor(private readonly portal: ClinicPortalAccess) {}

  async resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
    await this.portal.ownerOf(request, 'patients', request.params.id);
    return {};
  }
}

export const ClinicPatientHistoryResolver = clinicOwnedResolver('patients', 'clinic.patient.read');

/** Histórico do paciente (PLANEJAMENTO §14.2 e §15): pedidos com o status de cada exame. */
@Controller()
export class PatientHistoryController {
  constructor(
    private readonly portal: ClinicPortalAccess,
    private readonly listing: ListOrdersUseCase,
  ) {}

  @Get('patients/:id/history')
  @RequirePermission('patient.read', PatientHistoryScopeResolver)
  async lab(
    @Param('id', uuid()) id: string,
    @Query(new ZodBodyPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<Page<OrderView>> {
    return await this.listing.history(id, page);
  }

  @Get('clinic/patients/:id/history')
  @RequirePermission('clinic.patient.read', ClinicPatientHistoryResolver)
  async clinic(
    @Req() request: AuthenticatedRequest,
    @Param('id', uuid()) id: string,
    @Query(new ZodBodyPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<Page<OrderView>> {
    return await this.listing.history(id, page, this.portal.access(request, 'clinic.patient.read'));
  }
}
