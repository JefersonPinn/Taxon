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
  createSampleTypeRequestSchema,
  pageQuerySchema,
  updateSampleTypeRequestSchema,
  type CreateSampleTypeRequest,
  type Page,
  type PageQuery,
  type SampleTypeView,
  type UpdateSampleTypeRequest,
} from '@taxon/shared';
import { Authenticated, RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CreateSampleTypeUseCase } from '../application/create-sample-type.use-case.js';
import { ListSampleTypesUseCase } from '../application/list-sample-types.use-case.js';
import { UpdateSampleTypeUseCase } from '../application/update-sample-type.use-case.js';

@Controller('sample-types')
export class SampleTypesController {
  constructor(
    private readonly listSampleTypes: ListSampleTypesUseCase,
    private readonly createSampleType: CreateSampleTypeUseCase,
    private readonly updateSampleType: UpdateSampleTypeUseCase,
  ) {}

  @Get()
  @Authenticated()
  async list(
    @Query(new ZodBodyPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<Page<SampleTypeView>> {
    return await this.listSampleTypes.execute(query);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('catalog.manage')
  async create(
    @Body(new ZodBodyPipe(createSampleTypeRequestSchema)) body: CreateSampleTypeRequest,
  ): Promise<SampleTypeView> {
    return await this.createSampleType.execute(body);
  }

  @Patch(':id')
  @RequirePermission('catalog.manage')
  async update(
    // Id malformado responde como inexistente: 404, sem diferenciar.
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND })) id: string,
    @Body(new ZodBodyPipe(updateSampleTypeRequestSchema)) body: UpdateSampleTypeRequest,
  ): Promise<SampleTypeView> {
    return await this.updateSampleType.execute(id, body);
  }
}
