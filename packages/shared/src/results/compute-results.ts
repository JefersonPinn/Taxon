import type { PatientSex, RangeStatus, ResultType } from '../domain/enums.js';
import type { AnalyteId, SpeciesId } from '../domain/ids.js';
import type { QualitativeOption } from '../catalog/analyte.js';
import { evaluateFormula } from '../formula/evaluate-formula.js';
import { parseFormula } from '../formula/parse-formula.js';
import { classify, type ClassifiableResult } from '../range/classify.js';
import { parseResultValue } from '../range/parse-result-value.js';
import { selectRange, type ReferenceRange } from '../range/select-range.js';

/** Analito do exame como aparece na bancada. */
export interface WorksheetAnalyte {
  readonly id: AnalyteId;
  readonly code: string;
  readonly resultType: ResultType;
  readonly qualitativeOptions: readonly QualitativeOption[] | null;
  readonly formula: string | null;
  readonly isRequired: boolean;
}

/** Paciente no momento da coleta, para escolher a faixa (PLANEJAMENTO §9). */
export interface PatientContext {
  readonly speciesId: SpeciesId;
  readonly sex: PatientSex;
  readonly ageMonths: number | null;
  readonly at: Date;
}

export interface ComputedResult {
  readonly analyteId: AnalyteId;
  readonly valueRaw: string;
  readonly valueNumeric: string | null;
  readonly valueOption: string | null;
  readonly valueText: string | null;
  readonly rangeStatus: RangeStatus;
  readonly range: ReferenceRange | null;
}

export interface EntryProblem {
  readonly analyteId: AnalyteId;
  readonly code: 'RESULT_VALUE_INVALID' | 'RESULT_CALCULATED_READONLY' | 'RESULT_ANALYTE_UNKNOWN';
}

export interface ComputedWorksheet {
  readonly results: readonly ComputedResult[];
  /** Calculados que ainda não resolvem (insumo faltando ou divisão por zero). */
  readonly pending: readonly AnalyteId[];
  readonly problems: readonly EntryProblem[];
}

type Valor = Pick<ComputedResult, 'valueRaw' | 'valueNumeric' | 'valueOption' | 'valueText'> & {
  readonly classifiable: ClassifiableResult;
};

/**
 * Interpreta o que foi digitado, resolve os calculados pela DSL e classifica cada resultado
 * com a faixa da espécie (CLAUDE.md §6.5). Valor em branco é "não preenchido". Com algum
 * problema de digitação, nenhum resultado é devolvido.
 */
export function computeResults(
  analytes: readonly WorksheetAnalyte[],
  entries: ReadonlyMap<AnalyteId, string>,
  ranges: readonly ReferenceRange[],
  patient: PatientContext,
): ComputedWorksheet {
  const problems: EntryProblem[] = [];
  const valores = new Map<AnalyteId, Valor>();
  for (const [analyteId, bruto] of entries) {
    const analito = analytes.find((a) => a.id === analyteId);
    if (analito === undefined) {
      problems.push({ analyteId, code: 'RESULT_ANALYTE_UNKNOWN' });
      continue;
    }
    if (analito.resultType === 'CALCULATED') {
      problems.push({ analyteId, code: 'RESULT_CALCULATED_READONLY' });
      continue;
    }
    if (bruto.trim() === '') {
      continue;
    }
    const valor = interpretar(analito, bruto);
    if (valor === null) {
      problems.push({ analyteId, code: 'RESULT_VALUE_INVALID' });
    } else {
      valores.set(analyteId, valor);
    }
  }
  if (problems.length > 0) {
    return { results: [], pending: [], problems: ordenar(problems, analytes, entries) };
  }

  const calculados = analytes.filter((a) => a.resultType === 'CALCULATED');
  let avancou = true;
  while (avancou) {
    avancou = false;
    for (const analito of calculados) {
      if (valores.has(analito.id)) continue;
      const valor = calcular(analito, analytes, valores);
      if (valor !== null) {
        valores.set(analito.id, valor);
        avancou = true;
      }
    }
  }

  const results = analytes.flatMap((analito): ComputedResult[] => {
    const valor = valores.get(analito.id);
    if (valor === undefined) return [];
    const range = selectRange(ranges, { ...patient, analyteId: analito.id });
    const { classifiable, ...campos } = valor;
    return [
      { analyteId: analito.id, ...campos, rangeStatus: classify(classifiable, range), range },
    ];
  });
  return {
    results,
    pending: calculados.filter((a) => !valores.has(a.id)).map((a) => a.id),
    problems: [],
  };
}

/** Obrigatórios sem resultado; calculado obrigatório pendente também falta (RN-ITEM-03). */
export function missingRequired(
  analytes: readonly WorksheetAnalyte[],
  results: readonly Pick<ComputedResult, 'analyteId'>[],
): readonly AnalyteId[] {
  return analytes
    .filter((a) => a.isRequired && !results.some((r) => r.analyteId === a.id))
    .map((a) => a.id);
}

function interpretar(analito: WorksheetAnalyte, bruto: string): Valor | null {
  const texto = bruto.trim();
  switch (analito.resultType) {
    case 'NUMERIC': {
      const numero = parseResultValue(bruto);
      return numero === null
        ? null
        : {
            valueRaw: numero.valueRaw,
            valueNumeric: numero.value,
            valueOption: null,
            valueText: null,
            classifiable: { type: 'NUMERIC', value: numero.value },
          };
    }
    case 'QUALITATIVE': {
      const opcao = analito.qualitativeOptions?.find((o) => o.label === texto);
      return opcao === undefined
        ? null
        : {
            valueRaw: texto,
            valueNumeric: null,
            valueOption: opcao.label,
            valueText: null,
            classifiable: { type: 'QUALITATIVE', isNormal: opcao.isNormal },
          };
    }
    case 'TEXT':
      return {
        valueRaw: texto,
        valueNumeric: null,
        valueOption: null,
        valueText: texto,
        classifiable: { type: 'TEXT' },
      };
    case 'CALCULATED':
      return null;
  }
}

function calcular(
  analito: WorksheetAnalyte,
  analytes: readonly WorksheetAnalyte[],
  valores: ReadonlyMap<AnalyteId, Valor>,
): Valor | null {
  const formula = parseFormula(analito.formula ?? '');
  if (!formula.ok) return null;
  const insumos = new Map<string, string>();
  for (const a of analytes) {
    const numero = valores.get(a.id)?.valueNumeric;
    if (numero !== undefined && numero !== null) insumos.set(a.code, numero);
  }
  const avaliado = evaluateFormula(formula.ast, insumos);
  return avaliado.status === 'OK'
    ? {
        valueRaw: avaliado.value,
        valueNumeric: avaliado.value,
        valueOption: null,
        valueText: null,
        classifiable: { type: 'CALCULATED', value: avaliado.value },
      }
    : null;
}

/** Problemas na ordem dos analitos do exame; os desconhecidos vão por último. */
function ordenar(
  problems: readonly EntryProblem[],
  analytes: readonly WorksheetAnalyte[],
  entries: ReadonlyMap<AnalyteId, string>,
): readonly EntryProblem[] {
  const ordem = [...analytes.map((a) => a.id), ...entries.keys()];
  return [...problems].sort((a, b) => ordem.indexOf(a.analyteId) - ordem.indexOf(b.analyteId));
}
