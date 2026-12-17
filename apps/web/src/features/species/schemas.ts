import {
  createSpeciesRequestSchema,
  updateSpeciesRequestSchema,
  type CreateSpeciesRequest,
  type UpdateSpeciesRequest,
} from '@taxon/shared';
import { z } from 'zod';

/** Valores crus do formulário (o mesmo formato para cadastrar e editar). */
const valores = z.object({
  commonName: z.string(),
  scientificName: z.string(),
  isActive: z.boolean(),
});
export type SpeciesFormValues = z.input<typeof valores>;

/** Texto opcional: vazio vai à API como `null`. */
const ouNulo = (v: string) => (v.trim() === '' ? null : v);

/** O formulário é convertido e validado pelos schemas do shared, os mesmos da API. */
export const createSpeciesFormSchema = valores
  .transform((v): CreateSpeciesRequest => ({
    commonName: v.commonName,
    scientificName: ouNulo(v.scientificName),
  }))
  .pipe(createSpeciesRequestSchema);

export const updateSpeciesFormSchema = valores
  .transform((v): UpdateSpeciesRequest => ({
    commonName: v.commonName,
    scientificName: ouNulo(v.scientificName),
    isActive: v.isActive,
  }))
  .pipe(updateSpeciesRequestSchema);
