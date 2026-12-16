import type { PatientSex, RangeSex } from '../domain/enums.js';
import type { AnalyteId, ReferenceRangeId, SpeciesId } from '../domain/ids.js';

/** Limites numéricos trafegam como string decimal (CLAUDE.md §5: nunca float). */
export interface ReferenceRange {
  readonly id: ReferenceRangeId;
  readonly analyteId: AnalyteId;
  readonly speciesId: SpeciesId;
  readonly sex: RangeSex;
  readonly minAgeMonths: number | null;
  readonly maxAgeMonths: number | null;
  readonly optimalMin: string | null;
  readonly optimalMax: string | null;
  readonly criticalMin: string | null;
  readonly criticalMax: string | null;
  readonly referenceText: string | null;
  readonly validFrom: Date;
  readonly validTo: Date | null;
}

export interface RangeQuery {
  readonly analyteId: AnalyteId;
  readonly speciesId: SpeciesId;
  readonly sex: PatientSex;
  readonly ageMonths: number | null;
  readonly at: Date;
}

export function selectRange(
  ranges: readonly ReferenceRange[],
  query: RangeQuery,
): ReferenceRange | null {
  const candidates = ranges.filter(
    (r) =>
      r.analyteId === query.analyteId &&
      r.speciesId === query.speciesId &&
      isValidAt(r, query.at) &&
      coversAge(r, query.ageMonths),
  );
  // Paciente UNKNOWN nunca casa com faixa M/F: o único caminho é a faixa ANY.
  const sameSex = candidates.find((r) => r.sex === query.sex);
  return sameSex ?? candidates.find((r) => r.sex === 'ANY') ?? null;
}

function isValidAt(range: ReferenceRange, at: Date): boolean {
  const started = range.validFrom.getTime() <= at.getTime();
  const notEnded = range.validTo === null || at.getTime() < range.validTo.getTime();
  return started && notEnded;
}

function coversAge(range: ReferenceRange, ageMonths: number | null): boolean {
  if (ageMonths === null) {
    return range.minAgeMonths === null && range.maxAgeMonths === null;
  }
  const aboveMin = range.minAgeMonths === null || range.minAgeMonths <= ageMonths;
  const belowMax = range.maxAgeMonths === null || ageMonths < range.maxAgeMonths;
  return aboveMin && belowMax;
}
