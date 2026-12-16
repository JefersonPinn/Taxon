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
  createAnalyteRequestSchema,
  pageQuerySchema,
  updateAnalyteRequestSchema,
  type AnalyteView,
  type CreateAnalyteRequest,
  type Page,
  type PageQuery,
  type UpdateAnalyteRequest,
} from '@taxon/shared';
import { Authenticated, RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CreateAnalyteUseCase } from '../application/create-analyte.use-case.js';
import { ListAnalytesUseCase } from '../application/list-analytes.use-case.js';
import { UpdateAnalyteUseCase } from '../application/update-analyte.use-case.js';

@Controller('analytes')
export class AnalytesController {
  constructor(
    private readonly listAnalytes: ListAnalytesUseCase,
    private readonly createAnalyte: CreateAnalyteUseCase,
    private readonly updateAnalyte: UpdateAnalyteUseCase,
  ) {}

  @Get()
  @Authenticated()
  async list(
    @Query(new ZodBodyPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<Page<AnalyteView>> {
    return await this.listAnalytes.execute(query);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('catalog.manage')
  async create(
    @Body(new ZodBodyPipe(createAnalyteRequestSchema)) body: CreateAnalyteRequest,
  ): Promise<AnalyteView> {
    return await this.createAnalyte.execute(body);
  }

  @Patch(':id')
  @RequirePermission('catalog.manage')
  async update(
    // Id malformado responde como inexistente: 404, sem diferenciar.
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND })) id: string,
    @Body(new ZodBodyPipe(updateAnalyteRequestSchema)) body: UpdateAnalyteRequest,
  ): Promise<AnalyteView> {
    return await this.updateAnalyte.execute(id, body);
  }
}
