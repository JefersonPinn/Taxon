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
  createTutorRequestSchema,
  tutorListQuerySchema,
  updateTutorRequestSchema,
  type CreateTutorRequest,
  type Page,
  type TutorListQuery,
  type TutorView,
  type UpdateTutorRequest,
} from '@taxon/shared';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CreateTutorUseCase } from '../application/create-tutor.use-case.js';
import { ListTutorsUseCase } from '../application/list-tutors.use-case.js';
import { UpdateTutorUseCase } from '../application/update-tutor.use-case.js';

/** Id malformado responde como inexistente: 404, sem diferenciar. */
const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/** Rotas do lab; as do portal da clínica (`clinic.patient.*`) vêm na Fase 4. */
@Controller('tutors')
export class TutorsController {
  constructor(
    private readonly listing: ListTutorsUseCase,
    private readonly createTutor: CreateTutorUseCase,
    private readonly updateTutor: UpdateTutorUseCase,
  ) {}

  @Get()
  @RequirePermission('patient.read')
  async list(
    @Query(new ZodBodyPipe(tutorListQuerySchema)) query: TutorListQuery,
  ): Promise<Page<TutorView>> {
    return await this.listing.list(query);
  }

  @Get(':id')
  @RequirePermission('patient.read')
  async get(@Param('id', uuid()) id: string): Promise<TutorView> {
    return await this.listing.get(id);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('patient.write')
  async create(
    @Body(new ZodBodyPipe(createTutorRequestSchema)) body: CreateTutorRequest,
  ): Promise<TutorView> {
    return await this.createTutor.execute(body);
  }

  @Patch(':id')
  @RequirePermission('patient.write')
  async update(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(updateTutorRequestSchema)) body: UpdateTutorRequest,
  ): Promise<TutorView> {
    return await this.updateTutor.execute(id, body);
  }
}
