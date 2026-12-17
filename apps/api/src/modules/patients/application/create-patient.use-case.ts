import { Inject, Injectable } from '@nestjs/common';
import type { CreatePatientRequest, PatientView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { ClinicRequiredError, PatientBirthDateFutureError } from '../domain/errors.js';
import { PATIENT_REPOSITORY, type PatientRepository } from '../domain/ports.js';

/** Cadastra paciente na clínica indicada pelo lab (RN-PAT-02); o tutor é da mesma clínica. */
@Injectable()
@Mutation({ entity: 'patient', action: 'CREATE' })
export class CreatePatientUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(PATIENT_REPOSITORY) private readonly patients: PatientRepository,
  ) {}

  async execute(input: CreatePatientRequest): Promise<PatientView> {
    const { clinicId } = input;
    if (clinicId === undefined) {
      throw new ClinicRequiredError();
    }
    return await this.uow.run(async (tx, actor) => {
      const birthDate = input.birthDate ?? null;
      if (birthDate !== null && birthDate > (await this.patients.today(tx, actor.tenantId))) {
        throw new PatientBirthDateFutureError();
      }
      const criado = await this.patients.create(tx, actor.tenantId, {
        clinicId,
        tutorId: input.tutorId ?? null,
        name: input.name,
        speciesId: input.speciesId,
        breed: input.breed ?? null,
        sex: input.sex,
        neutered: input.neutered ?? null,
        birthDate,
        birthDateIsEstimated: input.birthDateIsEstimated,
        microchip: input.microchip ?? null,
        notes: input.notes ?? null,
      });
      const { id: entityId, ...newData } = criado;
      await this.audit.record(tx, this, { entityId, newData });
      return criado;
    });
  }
}
