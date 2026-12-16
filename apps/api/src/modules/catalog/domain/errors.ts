import { DomainError } from '../../../core/errors/domain-error.js';

/** Nome comum já usado por outra espécie do tenant, sem diferenciar caixa (RN-CAT-01). */
export class SpeciesNameTakenError extends DomainError {
  constructor() {
    super('SPECIES_NAME_TAKEN', 'CONFLICT', 'Já existe uma espécie com esse nome.');
  }
}

/** Inexistente ou de outro tenant: a mesma resposta, sem revelar existência. */
export class SpeciesNotFoundError extends DomainError {
  constructor() {
    super('SPECIES_NOT_FOUND', 'NOT_FOUND', 'Espécie não encontrada.');
  }
}

/** Inexistente ou de outro tenant: a mesma resposta, sem revelar existência. */
export class SampleTypeNotFoundError extends DomainError {
  constructor() {
    super('SAMPLE_TYPE_NOT_FOUND', 'NOT_FOUND', 'Tipo de amostra não encontrado.');
  }
}
