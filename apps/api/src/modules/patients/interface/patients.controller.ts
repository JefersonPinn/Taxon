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
  createPatientRequestSchema,
  patientListQuerySchema,
  updatePatientRequestSchema,
  type CreatePatientRequest,
  type Page,
  type PatientListQuery,
  type PatientView,
  type UpdatePatientRequest,
} from '@taxon/shared';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CreatePatientUseCase } from '../application/create-patient.use-case.js';
import { ListPatientsUseCase } from '../application/list-patients.use-case.js';
import { UpdatePatientUseCase } from '../application/update-patient.use-case.js';

/** Id malformado responde como inexistente: 404, sem diferenciar. */
const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/**
 * Rotas do lab; as do portal da clínica (`clinic.patient.*`) e o histórico
 * (`/patients/:id/history`) vêm na Fase 4.
 */
@Controller('patients')
export class PatientsController {
  constructor(
    private readonly listing: ListPatientsUseCase,
    private readonly createPatient: CreatePatientUseCase,
    private readonly updatePatient: UpdatePatientUseCase,
  ) {}

  @Get()
  @RequirePermission('patient.read')
  async list(
    @Query(new ZodBodyPipe(patientListQuerySchema)) query: PatientListQuery,
  ): Promise<Page<PatientView>> {
    return await this.listing.list(query);
  }

  @Get(':id')
  @RequirePermission('patient.read')
  async get(@Param('id', uuid()) id: string): Promise<PatientView> {
    return await this.listing.get(id);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('patient.write')
  async create(
    @Body(new ZodBodyPipe(createPatientRequestSchema)) body: CreatePatientRequest,
  ): Promise<PatientView> {
    return await this.createPatient.execute(body);
  }

  @Patch(':id')
  @RequirePermission('patient.write')
  async update(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(updatePatientRequestSchema)) body: UpdatePatientRequest,
  ): Promise<PatientView> {
    return await this.updatePatient.execute(id, body);
  }
}
