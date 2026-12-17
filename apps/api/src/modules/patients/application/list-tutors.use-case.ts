import { Inject, Injectable } from '@nestjs/common';
import type { Page, TutorListQuery, TutorView } from '@taxon/shared';
import { PersonalDataKeys } from '../../../core/crypto/personal-data-keys.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { TutorNotFoundError } from '../domain/errors.js';
import { TUTOR_REPOSITORY, type TutorRepository } from '../domain/ports.js';
import { revealTutor } from './tutor-fields.js';

@Injectable()
export class ListTutorsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly keys: PersonalDataKeys,
    @Inject(TUTOR_REPOSITORY) private readonly tutors: TutorRepository,
  ) {}

  async list(query: TutorListQuery): Promise<Page<TutorView>> {
    return await this.uow.run(async (tx, actor) => {
      const pagina = await this.tutors.list(tx, query);
      const keyring = await this.keys.forTenant(tx, actor.tenantId);
      return { ...pagina, items: pagina.items.map((t) => revealTutor(keyring, t)) };
    });
  }

  async get(id: string): Promise<TutorView> {
    return await this.uow.run(async (tx, actor) => {
      const tutor = await this.tutors.find(tx, id, false);
      if (tutor === undefined) {
        throw new TutorNotFoundError();
      }
      return revealTutor(await this.keys.forTenant(tx, actor.tenantId), tutor);
    });
  }
}
