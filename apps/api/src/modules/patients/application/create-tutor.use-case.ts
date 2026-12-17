import { Inject, Injectable } from '@nestjs/common';
import type { CreateTutorRequest, TutorView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { PersonalDataKeys } from '../../../core/crypto/personal-data-keys.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import { ClinicRequiredError } from '../domain/errors.js';
import { TUTOR_REPOSITORY, type TutorRepository } from '../domain/ports.js';
import { cifradoNaAuditoria, revealTutor } from './tutor-fields.js';

/** Cadastra tutor com telefone e e-mail cifrados pela chave própria (RN-LGPD-01, 02). */
@Injectable()
@Mutation({ entity: 'tutor', action: 'CREATE' })
export class CreateTutorUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly keys: PersonalDataKeys,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(TUTOR_REPOSITORY) private readonly tutors: TutorRepository,
  ) {}

  async execute(input: CreateTutorRequest): Promise<TutorView> {
    const { clinicId } = input;
    if (clinicId === undefined) {
      throw new ClinicRequiredError();
    }
    return await this.uow.run(async (tx, actor) => {
      const keyring = await this.keys.forTenant(tx, actor.tenantId);
      const id = this.ids.next();
      const { cipher, keyEnc } = keyring.newRecord(id);
      const tutor = {
        id,
        clinicId,
        name: input.name,
        phoneEnc: cipher.seal('phone', input.phone ?? null),
        emailEnc: cipher.seal('email', input.email ?? null),
        dekEnc: keyEnc,
        notes: input.notes ?? null,
      };
      await this.tutors.create(tx, actor.tenantId, tutor);
      await this.audit.record(tx, this, {
        entityId: id,
        newData: {
          clinicId,
          name: tutor.name,
          notes: tutor.notes,
          phoneEnc: cifradoNaAuditoria(tutor.phoneEnc),
          emailEnc: cifradoNaAuditoria(tutor.emailEnc),
        },
      });
      return revealTutor(keyring, tutor);
    });
  }
}
