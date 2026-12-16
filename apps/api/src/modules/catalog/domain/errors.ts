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

/** Código já usado por outro analito do tenant (o código é normalizado para maiúsculas). */
export class AnalyteCodeTakenError extends DomainError {
  constructor() {
    super('ANALYTE_CODE_TAKEN', 'CONFLICT', 'Já existe um analito com esse código.');
  }
}

/** Inexistente ou de outro tenant: a mesma resposta, sem revelar existência. */
export class AnalyteNotFoundError extends DomainError {
  constructor() {
    super('ANALYTE_NOT_FOUND', 'NOT_FOUND', 'Analito não encontrado.');
  }
}

/** Campo que não existe para o tipo de resultado do analito (ex.: fórmula em numérico). */
export class AnalyteFieldNotApplicableError extends DomainError {
  constructor() {
    super(
      'ANALYTE_FIELD_NOT_APPLICABLE',
      'INVALID',
      'Esse campo não se aplica ao tipo de resultado do analito.',
    );
  }
}

/** Código já usado por outro exame do tenant (o código é normalizado para maiúsculas). */
export class ExamCodeTakenError extends DomainError {
  constructor() {
    super('EXAM_CODE_TAKEN', 'CONFLICT', 'Já existe um exame com esse código.');
  }
}

/** Inexistente ou de outro tenant: a mesma resposta, sem revelar existência. */
export class ExamNotFoundError extends DomainError {
  constructor() {
    super('EXAM_NOT_FOUND', 'NOT_FOUND', 'Exame não encontrado.');
  }
}

/** Analito informado na composição não existe no tenant (ou é de outro tenant). */
export class ExamAnalyteUnknownError extends DomainError {
  constructor() {
    super('EXAM_ANALYTE_UNKNOWN', 'INVALID', 'Um dos analitos do exame não existe no laboratório.');
  }
}

/** Tipo de amostra informado não existe no tenant (ou é de outro tenant). */
export class ExamSampleTypeUnknownError extends DomainError {
  constructor() {
    super(
      'EXAM_SAMPLE_TYPE_UNKNOWN',
      'INVALID',
      'O tipo de amostra do exame não existe no laboratório.',
    );
  }
}

export class FormulaSyntaxError extends DomainError {
  constructor(position: number) {
    super(
      'FORMULA_SYNTAX',
      'INVALID',
      `A fórmula tem um erro de sintaxe na posição ${String(position)}.`,
    );
  }
}

/** A fórmula usa um analito que não está no mesmo exame (RN-FORM-03). */
export class FormulaUnknownRefError extends DomainError {
  constructor(analyteCode: string, reference: string) {
    super(
      'FORMULA_UNKNOWN_REF',
      'INVALID',
      `A fórmula de ${analyteCode} usa ${reference}, que não está no exame.`,
    );
  }
}

export class FormulaCycleError extends DomainError {
  constructor(cycle: readonly string[]) {
    super('FORMULA_CYCLE', 'INVALID', `As fórmulas formam um ciclo: ${cycle.join(' → ')}.`);
  }
}

/** Inexistente ou de outro tenant: a mesma resposta, sem revelar existência. */
export class SampleTypeNotFoundError extends DomainError {
  constructor() {
    super('SAMPLE_TYPE_NOT_FOUND', 'NOT_FOUND', 'Tipo de amostra não encontrado.');
  }
}
