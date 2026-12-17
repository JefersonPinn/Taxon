import { Module } from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module.js';
import { CreatePatientUseCase } from './application/create-patient.use-case.js';
import { CreateTutorUseCase } from './application/create-tutor.use-case.js';
import { ListPatientsUseCase } from './application/list-patients.use-case.js';
import { ListTutorsUseCase } from './application/list-tutors.use-case.js';
import { UpdatePatientUseCase } from './application/update-patient.use-case.js';
import { UpdateTutorUseCase } from './application/update-tutor.use-case.js';
import { PATIENT_REPOSITORY, TUTOR_REPOSITORY } from './domain/ports.js';
import { PgPatientRepository } from './infrastructure/pg-patient.repository.js';
import { PgTutorRepository } from './infrastructure/pg-tutor.repository.js';
import {
  ClinicPatientsController,
  ClinicTutorsController,
} from './interface/clinic-patients.controller.js';
import { CLINIC_PORTAL_RESOLVERS } from './interface/clinic-portal.resolvers.js';
import { PatientsController } from './interface/patients.controller.js';
import { TutorsController } from './interface/tutors.controller.js';

/** Tutores e pacientes, pelo lab e pelo portal da clínica (PLANEJAMENTO §4.1, §7.4 e §15). */
@Module({
  imports: [AuthModule],
  controllers: [
    TutorsController,
    PatientsController,
    ClinicTutorsController,
    ClinicPatientsController,
  ],
  providers: [
    { provide: TUTOR_REPOSITORY, useClass: PgTutorRepository },
    { provide: PATIENT_REPOSITORY, useClass: PgPatientRepository },
    ListTutorsUseCase,
    CreateTutorUseCase,
    UpdateTutorUseCase,
    ListPatientsUseCase,
    CreatePatientUseCase,
    UpdatePatientUseCase,
    ...CLINIC_PORTAL_RESOLVERS,
  ],
})
export class PatientsModule {}
