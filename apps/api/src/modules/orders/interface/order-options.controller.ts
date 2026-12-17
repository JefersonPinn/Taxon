import { Controller, Get, HttpStatus, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  branchOptionsQuerySchema,
  type BranchOption,
  type BranchOptionsQuery,
  type NamedOption,
  type VetOption,
} from '@taxon/shared';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { ReadOrderOptionsUseCase } from '../application/read-order-options.use-case.js';
import { OrderCreateAnywhere } from './clinic-order.resolvers.js';

const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/**
 * Listas mínimas para o lab abrir pedido (PLANEJAMENTO §15): quem tem `order.create` em algum
 * escopo lê id e nome de clínicas, filiais, unidades e vets aptos, sem `clinic.manage`.
 */
@Controller('order-options')
export class OrderOptionsController {
  constructor(private readonly options: ReadOrderOptionsUseCase) {}

  @Get('clinics')
  @RequirePermission('order.create', OrderCreateAnywhere)
  async clinics(): Promise<readonly NamedOption[]> {
    return await this.options.clinics();
  }

  @Get('clinics/:id/branches')
  @RequirePermission('order.create', OrderCreateAnywhere)
  async branches(@Param('id', uuid()) id: string): Promise<readonly BranchOption[]> {
    return await this.options.branchesOf(id);
  }

  @Get('lab-units')
  @RequirePermission('order.create', OrderCreateAnywhere)
  async labUnits(): Promise<readonly NamedOption[]> {
    return await this.options.labUnits();
  }

  @Get('vets')
  @RequirePermission('order.create', OrderCreateAnywhere)
  async vets(
    @Query(new ZodBodyPipe(branchOptionsQuerySchema)) query: BranchOptionsQuery,
  ): Promise<readonly VetOption[]> {
    return await this.options.vets(query.clinicBranchId);
  }
}
