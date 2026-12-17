import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  createLabUnitRequestSchema,
  pageQuerySchema,
  updateLabUnitRequestSchema,
  type CreateLabUnitRequest,
  type LabUnitView,
  type Page,
  type PageQuery,
  type UpdateLabUnitRequest,
} from '@taxon/shared';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CreateLabUnitUseCase } from '../application/create-lab-unit.use-case.js';
import { ListLabUnitsUseCase } from '../application/list-lab-units.use-case.js';
import { UpdateLabUnitUseCase } from '../application/update-lab-unit.use-case.js';

@Controller('lab-units')
export class LabUnitsController {
  constructor(
    private readonly listUnits: ListLabUnitsUseCase,
    private readonly createUnit: CreateLabUnitUseCase,
    private readonly updateUnit: UpdateLabUnitUseCase,
  ) {}

  @Get()
  @RequirePermission('lab_unit.manage')
  async list(
    @Query(new ZodBodyPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<Page<LabUnitView>> {
    return await this.listUnits.execute(query);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('lab_unit.manage')
  async create(
    @Body(new ZodBodyPipe(createLabUnitRequestSchema)) body: CreateLabUnitRequest,
  ): Promise<LabUnitView> {
    return await this.createUnit.execute(body);
  }

  @Patch(':id')
  @RequirePermission('lab_unit.manage')
  async update(
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND })) id: string,
    @Body(new ZodBodyPipe(updateLabUnitRequestSchema)) body: UpdateLabUnitRequest,
  ): Promise<LabUnitView> {
    return await this.updateUnit.execute(id, body);
  }
}
