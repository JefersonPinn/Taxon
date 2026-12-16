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
  createSpeciesRequestSchema,
  pageQuerySchema,
  updateSpeciesRequestSchema,
  type CreateSpeciesRequest,
  type Page,
  type PageQuery,
  type SpeciesView,
  type UpdateSpeciesRequest,
} from '@taxon/shared';
import { Authenticated, RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CreateSpeciesUseCase } from '../application/create-species.use-case.js';
import { ListSpeciesUseCase } from '../application/list-species.use-case.js';
import { UpdateSpeciesUseCase } from '../application/update-species.use-case.js';

@Controller('species')
export class SpeciesController {
  constructor(
    private readonly listSpecies: ListSpeciesUseCase,
    private readonly createSpecies: CreateSpeciesUseCase,
    private readonly updateSpecies: UpdateSpeciesUseCase,
  ) {}

  @Get()
  @Authenticated()
  async list(
    @Query(new ZodBodyPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<Page<SpeciesView>> {
    return await this.listSpecies.execute(query);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('catalog.manage')
  async create(
    @Body(new ZodBodyPipe(createSpeciesRequestSchema)) body: CreateSpeciesRequest,
  ): Promise<SpeciesView> {
    return await this.createSpecies.execute(body);
  }

  @Patch(':id')
  @RequirePermission('catalog.manage')
  async update(
    // Id malformado responde como inexistente: 404, sem diferenciar.
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND })) id: string,
    @Body(new ZodBodyPipe(updateSpeciesRequestSchema)) body: UpdateSpeciesRequest,
  ): Promise<SpeciesView> {
    return await this.updateSpecies.execute(id, body);
  }
}
