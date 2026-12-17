import {
  createTutorRequestSchema,
  updateTutorRequestSchema,
  type CreateTutorRequest,
  type UpdateTutorRequest,
} from '@taxon/shared';
import { z } from 'zod';

/**
 * Valores crus do formulário; `clinicId` só existe quando o campo Clínica é mostrado. Os
 * obrigatórios ficam aqui para os erros aparecerem juntos (um refine aborta o pipeline).
 */
const valores = z.object({
  clinicId: z.string().min(1).optional(),
  name: z.string().min(1),
  phone: z.string(),
  email: z.string(),
  notes: z.string(),
});
export type TutorFormValues = z.input<typeof valores>;

/** Texto opcional: vazio vai à API como `null`. */
const ouNulo = (v: string) => (v.trim() === '' ? null : v);

/** O formulário é convertido e validado pelos schemas do shared, os mesmos da API. */
export const createTutorFormSchema = valores
  .transform((v): CreateTutorRequest => ({
    name: v.name,
    phone: ouNulo(v.phone),
    email: ouNulo(v.email),
    notes: ouNulo(v.notes),
    ...(v.clinicId === undefined ? {} : { clinicId: v.clinicId }),
  }))
  .pipe(createTutorRequestSchema);

export const updateTutorFormSchema = valores
  .transform((v): UpdateTutorRequest => ({
    name: v.name,
    phone: ouNulo(v.phone),
    email: ouNulo(v.email),
    notes: ouNulo(v.notes),
  }))
  .pipe(updateTutorRequestSchema);
