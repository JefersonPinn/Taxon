import {
  createPatientRequestSchema,
  PATIENT_SEXES,
  updatePatientRequestSchema,
} from '@taxon/shared';
import { z } from 'zod';

/**
 * Valores crus do formulário; `clinicId` só existe quando o campo Clínica é mostrado. Os
 * obrigatórios ficam aqui para os erros aparecerem juntos (um refine aborta o pipeline).
 */
const valores = z.object({
  clinicId: z.string().min(1).optional(),
  name: z.string().min(1),
  speciesId: z.string().min(1),
  tutorId: z.string(),
  breed: z.string(),
  sex: z.enum(PATIENT_SEXES),
  neutered: z.enum(['', 'true', 'false']),
  birthDate: z.string(),
  birthDateIsEstimated: z.boolean(),
  microchip: z.string(),
});
export type PatientFormValues = z.input<typeof valores>;

/** Texto opcional ou seleção "nenhum": vazio vai à API como `null`. */
const ouNulo = (v: string) => (v.trim() === '' ? null : v);

/** Castrado é opcional na API: "não informado" vai como `null`, nunca como "não". */
const simNao = (v: '' | 'true' | 'false') => (v === '' ? null : v === 'true');

/**
 * Corpos já no formato de entrada dos schemas do shared (o `default` de `birthDateIsEstimated`
 * torna o campo opcional na entrada); o `pipe` valida contra eles.
 */
export type CreatePatientBody = z.input<typeof createPatientRequestSchema>;
export type UpdatePatientBody = z.input<typeof updatePatientRequestSchema>;

/** O formulário é convertido e validado pelos schemas do shared, os mesmos da API. */
export const createPatientFormSchema = valores
  .transform((v): CreatePatientBody => ({
    name: v.name,
    speciesId: v.speciesId,
    tutorId: ouNulo(v.tutorId),
    breed: ouNulo(v.breed),
    sex: v.sex,
    neutered: simNao(v.neutered),
    birthDate: ouNulo(v.birthDate),
    birthDateIsEstimated: v.birthDateIsEstimated,
    microchip: ouNulo(v.microchip),
    ...(v.clinicId === undefined ? {} : { clinicId: v.clinicId }),
  }))
  .pipe(createPatientRequestSchema);

export const updatePatientFormSchema = valores
  .transform((v): UpdatePatientBody => ({
    name: v.name,
    speciesId: v.speciesId,
    tutorId: ouNulo(v.tutorId),
    breed: ouNulo(v.breed),
    sex: v.sex,
    neutered: simNao(v.neutered),
    birthDate: ouNulo(v.birthDate),
    birthDateIsEstimated: v.birthDateIsEstimated,
    microchip: ouNulo(v.microchip),
  }))
  .pipe(updatePatientRequestSchema);
