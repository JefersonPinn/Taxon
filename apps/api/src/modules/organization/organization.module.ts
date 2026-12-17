import { Module } from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module.js';
import { CreateClinicBranchUseCase } from './application/create-clinic-branch.use-case.js';
import { CreateClinicUseCase } from './application/create-clinic.use-case.js';
import { CreateLabUnitUseCase } from './application/create-lab-unit.use-case.js';
import { ListClinicBranchesUseCase } from './application/list-clinic-branches.use-case.js';
import { ListClinicsUseCase } from './application/list-clinics.use-case.js';
import { ListLabUnitsUseCase } from './application/list-lab-units.use-case.js';
import { UpdateClinicBranchUseCase } from './application/update-clinic-branch.use-case.js';
import { UpdateClinicUseCase } from './application/update-clinic.use-case.js';
import { UpdateLabUnitUseCase } from './application/update-lab-unit.use-case.js';
import {
  CLINIC_BRANCH_REPOSITORY,
  CLINIC_REPOSITORY,
  LAB_UNIT_REPOSITORY,
} from './domain/ports.js';
import { PgClinicBranchRepository } from './infrastructure/pg-clinic-branch.repository.js';
import { PgClinicRepository } from './infrastructure/pg-clinic.repository.js';
import { PgLabUnitRepository } from './infrastructure/pg-lab-unit.repository.js';
import { ClinicsController } from './interface/clinics.controller.js';
import { LabUnitsController } from './interface/lab-units.controller.js';

/** Organização do laboratório (PLANEJAMENTO §7.2): unidades, clínicas e filiais. */
@Module({
  imports: [AuthModule],
  controllers: [LabUnitsController, ClinicsController],
  providers: [
    { provide: LAB_UNIT_REPOSITORY, useClass: PgLabUnitRepository },
    ListLabUnitsUseCase,
    CreateLabUnitUseCase,
    UpdateLabUnitUseCase,
    { provide: CLINIC_REPOSITORY, useClass: PgClinicRepository },
    ListClinicsUseCase,
    CreateClinicUseCase,
    UpdateClinicUseCase,
    { provide: CLINIC_BRANCH_REPOSITORY, useClass: PgClinicBranchRepository },
    ListClinicBranchesUseCase,
    CreateClinicBranchUseCase,
    UpdateClinicBranchUseCase,
  ],
})
export class OrganizationModule {}
