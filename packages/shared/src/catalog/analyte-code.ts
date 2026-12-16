import { z } from 'zod';

/** Fonte única do formato do código do analito: cadastro e DSL de fórmula (PLANEJAMENTO §5). */
export const ANALYTE_CODE_PATTERN = '[A-Z][A-Z0-9_]*';

export const analyteCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^${ANALYTE_CODE_PATTERN}$`));
export type AnalyteCode = z.infer<typeof analyteCodeSchema>;
