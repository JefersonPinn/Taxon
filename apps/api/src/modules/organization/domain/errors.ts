import { DomainError } from '../../../core/errors/domain-error.js';

/** Código já usado por outra unidade do tenant (o código é normalizado para maiúsculas). */
export class LabUnitCodeTakenError extends DomainError {
  constructor() {
    super('LAB_UNIT_CODE_TAKEN', 'CONFLICT', 'Já existe uma unidade com esse código.');
  }
}

/** Inexistente ou de outro tenant: a mesma resposta, sem revelar existência. */
export class LabUnitNotFoundError extends DomainError {
  constructor() {
    super('LAB_UNIT_NOT_FOUND', 'NOT_FOUND', 'Unidade não encontrada.');
  }
}

/** Inexistente ou de outro tenant: a mesma resposta, sem revelar existência. */
export class ClinicNotFoundError extends DomainError {
  constructor() {
    super('CLINIC_NOT_FOUND', 'NOT_FOUND', 'Clínica não encontrada.');
  }
}

/** Tabela de preço informada no corpo não existe no tenant. */
export class ClinicPriceTableNotFoundError extends DomainError {
  constructor() {
    super('CLINIC_PRICE_TABLE_NOT_FOUND', 'INVALID', 'A tabela de preço informada não existe.');
  }
}

/** Inexistente, de outro tenant ou de outra clínica que não a da rota. */
export class ClinicBranchNotFoundError extends DomainError {
  constructor() {
    super('CLINIC_BRANCH_NOT_FOUND', 'NOT_FOUND', 'Filial não encontrada.');
  }
}
