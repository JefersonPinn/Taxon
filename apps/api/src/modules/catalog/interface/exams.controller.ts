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
  createExamRequestSchema,
  pageQuerySchema,
  updateExamRequestSchema,
  type CreateExamRequest,
  type ExamView,
  type Page,
  type PageQuery,
  type UpdateExamRequest,
} from '@taxon/shared';
import { Authenticated, RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CreateExamUseCase } from '../application/create-exam.use-case.js';
import { ListExamsUseCase } from '../application/list-exams.use-case.js';
import { UpdateExamUseCase } from '../application/update-exam.use-case.js';

@Controller('exams')
export class ExamsController {
  constructor(
    private readonly listExams: ListExamsUseCase,
    private readonly createExam: CreateExamUseCase,
    private readonly updateExam: UpdateExamUseCase,
  ) {}

  @Get()
  @Authenticated()
  async list(@Query(new ZodBodyPipe(pageQuerySchema)) query: PageQuery): Promise<Page<ExamView>> {
    return await this.listExams.execute(query);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('catalog.manage')
  async create(
    @Body(new ZodBodyPipe(createExamRequestSchema)) body: CreateExamRequest,
  ): Promise<ExamView> {
    return await this.createExam.execute(body);
  }

  @Patch(':id')
  @RequirePermission('catalog.manage')
  async update(
    // Id malformado responde como inexistente: 404, sem diferenciar.
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND })) id: string,
    @Body(new ZodBodyPipe(updateExamRequestSchema)) body: UpdateExamRequest,
  ): Promise<ExamView> {
    return await this.updateExam.execute(id, body);
  }
}
