import { z } from 'zod';

const commonName = z.string().trim().min(1).max(100);
const scientificName = z.string().trim().min(1).max(200).nullable();

/** Corpo de `POST /species` (PLANEJAMENTO §15). Nome único no tenant sem diferenciar caixa. */
export const createSpeciesRequestSchema = z.strictObject({
  commonName,
  scientificName: scientificName.optional(),
});
export type CreateSpeciesRequest = z.infer<typeof createSpeciesRequestSchema>;

/** Corpo de `PATCH /species/:id`. Não existe exclusão: desativar é `isActive: false`. */
export const updateSpeciesRequestSchema = z
  .strictObject({
    commonName: commonName.optional(),
    scientificName: scientificName.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((corpo) => Object.keys(corpo).length > 0);
export type UpdateSpeciesRequest = z.infer<typeof updateSpeciesRequestSchema>;

export interface SpeciesView {
  readonly id: string;
  readonly commonName: string;
  readonly scientificName: string | null;
  readonly isActive: boolean;
}
