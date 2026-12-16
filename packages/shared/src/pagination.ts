import { z } from 'zod';

/** Paginação por cursor (PLANEJAMENTO §15): o cursor é o id do último item da página. */
export const pageQuerySchema = z.strictObject({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type PageQuery = z.infer<typeof pageQuerySchema>;

export interface Page<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}
