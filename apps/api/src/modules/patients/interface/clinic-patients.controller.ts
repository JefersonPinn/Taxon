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
  Req,
} from '@nestjs/common';
import {
  createPatientRequestSchema,
  createTutorRequestSchema,
  patientListQuerySchema,
  tutorListQuerySchema,
  updatePatientRequestSchema,
  updateTutorRequestSchema,
  type CreatePatientRequest,
  type CreateTutorRequest,
  type Page,
  type PatientListQuery,
  type PatientView,
  type PermissionCode,
  type TutorListQuery,
  type TutorView,
  type UpdatePatientRequest,
  type UpdateTutorRequest,
} from '@taxon/shared';
import { ClinicPortalAccess } from '../../../core/auth/clinic-portal.js';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import type { AuthenticatedRequest } from '../../../core/auth/request-auth.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CreatePatientUseCase } from '../application/create-patient.use-case.js';
import { CreateTutorUseCase } from '../application/create-tutor.use-case.js';
import { ListPatientsUseCase } from '../application/list-patients.use-case.js';
import { ListTutorsUseCase } from '../application/list-tutors.use-case.js';
import { UpdatePatientUseCase } from '../application/update-patient.use-case.js';
import { UpdateTutorUseCase } from '../application/update-tutor.use-case.js';
import {
  ClinicPatientReadResolver,
  ClinicPatientWriteResolver,
  ClinicReadTargetResolver,
  ClinicTutorReadResolver,
  ClinicTutorWriteResolver,
  ClinicWriteTargetResolver,
  clinicTarget,
} from './clinic-portal.resolvers.js';

/** Id malformado responde como inexistente: 404, sem diferenciar. */
const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/** Clínica já conferida pelo guard; a consulta se repete para o caso de uso receber o id. */
async function clinicaConferida(
  portal: ClinicPortalAccess,
  request: AuthenticatedRequest,
  permission: PermissionCode,
): Promise<{ clinicId?: string }> {
  const clinica = await clinicTarget(portal, request, permission);
  return clinica === undefined ? {} : { clinicId: clinica };
}

/** Pacientes pelo portal: a clínica sai do escopo do usuário (PLANEJAMENTO §15). */
@Controller('clinic/patients')
export class ClinicPatientsController {
  constructor(
    private readonly portal: ClinicPortalAccess,
    private readonly listing: ListPatientsUseCase,
    private readonly createPatient: CreatePatientUseCase,
    private readonly updatePatient: UpdatePatientUseCase,
  ) {}

  @Get()
  @RequirePermission('clinic.patient.read', ClinicReadTargetResolver)
  async list(
    @Req() request: AuthenticatedRequest,
    @Query(new ZodBodyPipe(patientListQuerySchema)) query: PatientListQuery,
  ): Promise<Page<PatientView>> {
    const clinica = await clinicaConferida(this.portal, request, 'clinic.patient.read');
    return await this.listing.list({ ...query, ...clinica });
  }

  @Get(':id')
  @RequirePermission('clinic.patient.read', ClinicPatientReadResolver)
  async get(@Param('id', uuid()) id: string): Promise<PatientView> {
    return await this.listing.get(id);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('clinic.patient.write', ClinicWriteTargetResolver)
  async create(
    @Req() request: AuthenticatedRequest,
    @Body(new ZodBodyPipe(createPatientRequestSchema)) body: CreatePatientRequest,
  ): Promise<PatientView> {
    const clinica = await clinicaConferida(this.portal, request, 'clinic.patient.write');
    return await this.createPatient.execute({ ...body, ...clinica });
  }

  @Patch(':id')
  @RequirePermission('clinic.patient.write', ClinicPatientWriteResolver)
  async update(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(updatePatientRequestSchema)) body: UpdatePatientRequest,
  ): Promise<PatientView> {
    return await this.updatePatient.execute(id, body);
  }
}

/** Tutores pelo portal, com as mesmas regras de clínica dos pacientes. */
@Controller('clinic/tutors')
export class ClinicTutorsController {
  constructor(
    private readonly portal: ClinicPortalAccess,
    private readonly listing: ListTutorsUseCase,
    private readonly createTutor: CreateTutorUseCase,
    private readonly updateTutor: UpdateTutorUseCase,
  ) {}

  @Get()
  @RequirePermission('clinic.patient.read', ClinicReadTargetResolver)
  async list(
    @Req() request: AuthenticatedRequest,
    @Query(new ZodBodyPipe(tutorListQuerySchema)) query: TutorListQuery,
  ): Promise<Page<TutorView>> {
    const clinica = await clinicaConferida(this.portal, request, 'clinic.patient.read');
    return await this.listing.list({ ...query, ...clinica });
  }

  @Get(':id')
  @RequirePermission('clinic.patient.read', ClinicTutorReadResolver)
  async get(@Param('id', uuid()) id: string): Promise<TutorView> {
    return await this.listing.get(id);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('clinic.patient.write', ClinicWriteTargetResolver)
  async create(
    @Req() request: AuthenticatedRequest,
    @Body(new ZodBodyPipe(createTutorRequestSchema)) body: CreateTutorRequest,
  ): Promise<TutorView> {
    const clinica = await clinicaConferida(this.portal, request, 'clinic.patient.write');
    return await this.createTutor.execute({ ...body, ...clinica });
  }

  @Patch(':id')
  @RequirePermission('clinic.patient.write', ClinicTutorWriteResolver)
  async update(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(updateTutorRequestSchema)) body: UpdateTutorRequest,
  ): Promise<TutorView> {
    return await this.updateTutor.execute(id, body);
  }
}
