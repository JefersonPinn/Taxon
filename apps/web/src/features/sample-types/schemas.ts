import {
  createSampleTypeRequestSchema,
  updateSampleTypeRequestSchema,
  type CreateSampleTypeRequest,
  type UpdateSampleTypeRequest,
} from '@taxon/shared';
import { z } from 'zod';

/** Valores crus do formulário (o mesmo formato para cadastrar e editar). */
const valores = z.object({
  name: z.string(),
  container: z.string(),
  instructions: z.string(),
  isActive: z.boolean(),
});
export type SampleTypeFormValues = z.input<typeof valores>;

/** Texto opcional: vazio vai à API como `null`. */
const ouNulo = (v: string) => (v.trim() === '' ? null : v);

/** O formulário é convertido e validado pelos schemas do shared, os mesmos da API. */
export const createSampleTypeFormSchema = valores
  .transform((v): CreateSampleTypeRequest => ({
    name: v.name,
    container: ouNulo(v.container),
    instructions: ouNulo(v.instructions),
  }))
  .pipe(createSampleTypeRequestSchema);

export const updateSampleTypeFormSchema = valores
  .transform((v): UpdateSampleTypeRequest => ({
    name: v.name,
    container: ouNulo(v.container),
    instructions: ouNulo(v.instructions),
    isActive: v.isActive,
  }))
  .pipe(updateSampleTypeRequestSchema);
