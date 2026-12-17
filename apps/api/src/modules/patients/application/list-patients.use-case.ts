import { Inject, Injectable } from '@nestjs/common';
import type { Page, PatientListQuery, PatientView } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { PatientNotFoundError } from '../domain/errors.js';
import { PATIENT_REPOSITORY, type PatientRepository } from '../domain/ports.js';

@Injectable()
export class ListPatientsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(PATIENT_REPOSITORY) private readonly patients: PatientRepository,
  ) {}

  async list(query: PatientListQuery): Promise<Page<PatientView>> {
    return await this.uow.run((tx) => this.patients.list(tx, query));
  }

  async get(id: string): Promise<PatientView> {
    return await this.uow.run(async (tx) => {
      const paciente = await this.patients.find(tx, id, false);
      if (paciente === undefined) {
        throw new PatientNotFoundError();
      }
      return paciente;
    });
  }
}
