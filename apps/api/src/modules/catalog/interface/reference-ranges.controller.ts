import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import {
  createReferenceRangeRequestSchema,
  listReferenceRangesQuerySchema,
  type CreateReferenceRangeRequest,
  type ListReferenceRangesQuery,
  type Page,
  type ReferenceRangeView,
} from '@taxon/shared';
import { Authenticated, RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CreateReferenceRangeUseCase } from '../application/create-reference-range.use-case.js';
import { ListReferenceRangesUseCase } from '../application/list-reference-ranges.use-case.js';

/** Sem PATCH nem DELETE: alterar faixa é cadastrar a nova (PLANEJAMENTO §5 e §15). */
@Controller('reference-ranges')
export class ReferenceRangesController {
  constructor(
    private readonly listRanges: ListReferenceRangesUseCase,
    private readonly createRange: CreateReferenceRangeUseCase,
  ) {}

  @Get()
  @Authenticated()
  async list(
    @Query(new ZodBodyPipe(listReferenceRangesQuerySchema)) query: ListReferenceRangesQuery,
  ): Promise<Page<ReferenceRangeView>> {
    return await this.listRanges.execute(query);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('reference_range.manage')
  async create(
    @Body(new ZodBodyPipe(createReferenceRangeRequestSchema)) body: CreateReferenceRangeRequest,
  ): Promise<ReferenceRangeView> {
    return await this.createRange.execute(body);
  }
}
