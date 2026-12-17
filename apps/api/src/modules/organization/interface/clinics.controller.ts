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
  createClinicBranchRequestSchema,
  createClinicRequestSchema,
  pageQuerySchema,
  updateClinicBranchRequestSchema,
  updateClinicRequestSchema,
  type ClinicBranchView,
  type ClinicView,
  type CreateClinicBranchRequest,
  type CreateClinicRequest,
  type Page,
  type PageQuery,
  type UpdateClinicBranchRequest,
  type UpdateClinicRequest,
} from '@taxon/shared';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CreateClinicBranchUseCase } from '../application/create-clinic-branch.use-case.js';
import { CreateClinicUseCase } from '../application/create-clinic.use-case.js';
import { ListClinicBranchesUseCase } from '../application/list-clinic-branches.use-case.js';
import { ListClinicsUseCase } from '../application/list-clinics.use-case.js';
import { UpdateClinicBranchUseCase } from '../application/update-clinic-branch.use-case.js';
import { UpdateClinicUseCase } from '../application/update-clinic.use-case.js';

/** Id malformado responde como inexistente: 404, sem diferenciar. */
const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

@Controller('clinics')
export class ClinicsController {
  constructor(
    private readonly listClinics: ListClinicsUseCase,
    private readonly createClinic: CreateClinicUseCase,
    private readonly updateClinic: UpdateClinicUseCase,
    private readonly listBranches: ListClinicBranchesUseCase,
    private readonly createBranch: CreateClinicBranchUseCase,
    private readonly updateBranch: UpdateClinicBranchUseCase,
  ) {}

  @Get()
  @RequirePermission('clinic.manage')
  async list(@Query(new ZodBodyPipe(pageQuerySchema)) query: PageQuery): Promise<Page<ClinicView>> {
    return await this.listClinics.execute(query);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('clinic.manage')
  async create(
    @Body(new ZodBodyPipe(createClinicRequestSchema)) body: CreateClinicRequest,
  ): Promise<ClinicView> {
    return await this.createClinic.execute(body);
  }

  @Patch(':id')
  @RequirePermission('clinic.manage')
  async update(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(updateClinicRequestSchema)) body: UpdateClinicRequest,
  ): Promise<ClinicView> {
    return await this.updateClinic.execute(id, body);
  }

  @Get(':clinicId/branches')
  @RequirePermission('clinic.manage')
  async listBranchesOf(
    @Param('clinicId', uuid()) clinicId: string,
    @Query(new ZodBodyPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<Page<ClinicBranchView>> {
    return await this.listBranches.execute(clinicId, query);
  }

  @Post(':clinicId/branches')
  @HttpCode(201)
  @RequirePermission('clinic.manage')
  async createBranchOf(
    @Param('clinicId', uuid()) clinicId: string,
    @Body(new ZodBodyPipe(createClinicBranchRequestSchema)) body: CreateClinicBranchRequest,
  ): Promise<ClinicBranchView> {
    return await this.createBranch.execute(clinicId, body);
  }

  @Patch(':clinicId/branches/:id')
  @RequirePermission('clinic.manage')
  async updateBranchOf(
    @Param('clinicId', uuid()) clinicId: string,
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(updateClinicBranchRequestSchema)) body: UpdateClinicBranchRequest,
  ): Promise<ClinicBranchView> {
    return await this.updateBranch.execute(clinicId, id, body);
  }
}
