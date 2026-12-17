import {
  createExamRequestSchema,
  updateExamRequestSchema,
  type ExamAnalyteView,
} from '@taxon/shared';
import { z } from 'zod';
import { decimalFromInput } from '@/lib/format';
import { examsMessages as m } from './messages';

/** Valores crus do formulário (o mesmo formato para cadastrar e editar). */
const valores = z.object({
  code: z.string(),
  name: z.string(),
  sampleTypeId: z.string().min(1, m.sampleTypeRequired),
  turnaroundHours: z.string(),
  urgentFactor: z.string(),
  isNotifiable: z.boolean(),
  isActive: z.boolean(),
  analyteIds: z.array(z.string()).min(1, m.analytesRequired),
});
export type ExamFormValues = z.input<typeof valores>;

/** Composição gravada do exame: a ordem dela é a ordem de exibição (RN-CAT-02). */
export type ComposicaoAtual = readonly ExamAnalyteView[];

/**
 * Analitos marcados vão na ordem da composição atual; os novos entram no fim, na ordem da
 * lista. A seção de cada analito é preservada, porque a API substitui a composição inteira.
 */
function composicao(ids: readonly string[], atual: ComposicaoAtual) {
  const posicao = (id: string) => {
    const i = atual.findIndex((a) => a.analyteId === id);
    return i === -1 ? atual.length : i;
  };
  return [...ids]
    .sort((a, b) => posicao(a) - posicao(b))
    .map((analyteId) => ({
      analyteId,
      section: atual.find((a) => a.analyteId === analyteId)?.section ?? null,
    }));
}

const campos = (v: ExamFormValues, atual: ComposicaoAtual) => ({
  code: v.code,
  name: v.name,
  sampleTypeId: v.sampleTypeId,
  turnaroundHours: Number(v.turnaroundHours),
  urgentFactor: decimalFromInput(v.urgentFactor) ?? '',
  isNotifiable: v.isNotifiable,
  analytes: composicao(v.analyteIds, atual),
});

/** O formulário é convertido e validado pelos schemas do shared, os mesmos da API. */
export function createExamFormSchema(atual: ComposicaoAtual = []) {
  return valores
    .transform((v): z.input<typeof createExamRequestSchema> => campos(v, atual))
    .pipe(createExamRequestSchema);
}

export function updateExamFormSchema(atual: ComposicaoAtual) {
  return valores
    .transform((v): z.input<typeof updateExamRequestSchema> => ({
      ...campos(v, atual),
      isActive: v.isActive,
    }))
    .pipe(updateExamRequestSchema);
}
