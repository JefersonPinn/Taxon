import { z } from 'zod';

const name = z.string().trim().min(1).max(100);
const container = z.string().trim().min(1).max(100).nullable();
const instructions = z.string().trim().min(1).max(2000).nullable();

/** Corpo de `POST /sample-types` (PLANEJAMENTO §7.3). Tubo e instruções saem na guia. */
export const createSampleTypeRequestSchema = z.strictObject({
  name,
  container: container.optional(),
  instructions: instructions.optional(),
});
export type CreateSampleTypeRequest = z.infer<typeof createSampleTypeRequestSchema>;

/** Corpo de `PATCH /sample-types/:id`. Não existe exclusão: desativar é `isActive: false`. */
export const updateSampleTypeRequestSchema = z
  .strictObject({
    name: name.optional(),
    container: container.optional(),
    instructions: instructions.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((corpo) => Object.keys(corpo).length > 0);
export type UpdateSampleTypeRequest = z.infer<typeof updateSampleTypeRequestSchema>;

export interface SampleTypeView {
  readonly id: string;
  readonly name: string;
  readonly container: string | null;
  readonly instructions: string | null;
  readonly isActive: boolean;
}
