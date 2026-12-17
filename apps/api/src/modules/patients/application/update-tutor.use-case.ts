import { Inject, Injectable } from '@nestjs/common';
import type { TutorView, UpdateTutorRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { PersonalDataKeys } from '../../../core/crypto/personal-data-keys.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { TutorNotFoundError } from '../domain/errors.js';
import { TUTOR_REPOSITORY, type StoredTutor, type TutorRepository } from '../domain/ports.js';
import { CAMPOS_PESSOAIS, cifradoNaAuditoria, revealTutor } from './tutor-fields.js';

type Trilha = Record<string, unknown>;

/** Altera tutor; campo pessoal alterado é cifrado de novo e auditado só cifrado (RN-LGPD-02). */
@Injectable()
@Mutation({ entity: 'tutor', action: 'UPDATE' })
export class UpdateTutorUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly keys: PersonalDataKeys,
    @Inject(TUTOR_REPOSITORY) private readonly tutors: TutorRepository,
  ) {}

  async execute(id: string, changes: UpdateTutorRequest): Promise<TutorView> {
    return await this.uow.run(async (tx, actor) => {
      const atual = await this.tutors.find(tx, id, true);
      if (atual === undefined) {
        throw new TutorNotFoundError();
      }
      const keyring = await this.keys.forTenant(tx, actor.tenantId);
      const { cipher, keyEnc } =
        atual.dekEnc === null
          ? keyring.newRecord(id)
          : { cipher: keyring.openRecord(id, atual.dekEnc), keyEnc: atual.dekEnc };
      const novo: StoredTutor = {
        ...atual,
        name: changes.name ?? atual.name,
        notes: changes.notes === undefined ? atual.notes : changes.notes,
        phoneEnc:
          changes.phone === undefined ? atual.phoneEnc : cipher.seal('phone', changes.phone),
        emailEnc:
          changes.email === undefined ? atual.emailEnc : cipher.seal('email', changes.email),
        dekEnc: keyEnc,
      };
      await this.tutors.update(tx, id, novo);
      const [antes, depois]: [Trilha, Trilha] = [{}, {}];
      for (const campo of ['name', 'notes'] as const) {
        if (changes[campo] !== undefined) {
          antes[campo] = atual[campo];
          depois[campo] = novo[campo];
        }
      }
      for (const campo of CAMPOS_PESSOAIS) {
        if (changes[campo] !== undefined) {
          antes[`${campo}Enc`] = cifradoNaAuditoria(atual[`${campo}Enc`]);
          depois[`${campo}Enc`] = cifradoNaAuditoria(novo[`${campo}Enc`]);
        }
      }
      await this.audit.record(tx, this, { entityId: id, oldData: antes, newData: depois });
      return revealTutor(keyring, novo);
    });
  }
}
