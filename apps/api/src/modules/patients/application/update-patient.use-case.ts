import { Inject, Injectable } from '@nestjs/common';
import type { PatientView, UpdatePatientRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { PatientBirthDateFutureError, PatientNotFoundError } from '../domain/errors.js';
import { PATIENT_REPOSITORY, type PatientRepository } from '../domain/ports.js';

/** Altera paciente; a clínica não muda e o tutor continua sendo da mesma clínica. */
@Injectable()
@Mutation({ entity: 'patient', action: 'UPDATE' })
export class UpdatePatientUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(PATIENT_REPOSITORY) private readonly patients: PatientRepository,
  ) {}

  async execute(id: string, changes: UpdatePatientRequest): Promise<PatientView> {
    return await this.uow.run(async (tx, actor) => {
      const atual = await this.patients.find(tx, id, true);
      if (atual === undefined) {
        throw new PatientNotFoundError();
      }
      const { birthDate } = changes;
      if (
        birthDate !== undefined &&
        birthDate !== null &&
        birthDate > (await this.patients.today(tx, actor.tenantId))
      ) {
        throw new PatientBirthDateFutureError();
      }
      const valor = <K extends keyof UpdatePatientRequest>(campo: K) =>
        changes[campo] === undefined ? atual[campo] : changes[campo];
      const atualizado = await this.patients.update(tx, id, {
        tutorId: valor('tutorId') ?? null,
        name: valor('name'),
        speciesId: valor('speciesId'),
        breed: valor('breed') ?? null,
        sex: valor('sex'),
        neutered: valor('neutered') ?? null,
        birthDate: valor('birthDate') ?? null,
        birthDateIsEstimated: valor('birthDateIsEstimated'),
        microchip: valor('microchip') ?? null,
        notes: valor('notes') ?? null,
      });
      const campos = Object.keys(changes) as (keyof UpdatePatientRequest)[];
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: Object.fromEntries(campos.map((c) => [c, atual[c]])),
        newData: Object.fromEntries(campos.map((c) => [c, atualizado[c]])),
      });
      return atualizado;
    });
  }
}
