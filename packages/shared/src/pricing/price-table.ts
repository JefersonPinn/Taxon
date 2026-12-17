import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { pageQuerySchema } from '../pagination.js';

/**
 * Dinheiro como texto decimal com ponto, até `numeric(12,2)` (CLAUDE.md §5): nunca float.
 * A saída sempre tem 2 casas.
 */
export const moneySchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(?:\.\d{1,2})?$/)
  .transform((v) => new Decimal(v).toFixed(2));

export const createPriceTableRequestSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  isDefault: z.boolean().default(false),
});
export type CreatePriceTableRequest = z.infer<typeof createPriceTableRequestSchema>;

/** Marcar como padrão desmarca a anterior (uma padrão por laboratório). */
export const updatePriceTableRequestSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(100).optional(),
    isDefault: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0);
export type UpdatePriceTableRequest = z.infer<typeof updatePriceTableRequestSchema>;

/**
 * Corpo de `POST /price-tables/:id/items`: o preço vale a partir do relógio do banco e
 * encerra o anterior do mesmo exame. Sem início retroativo.
 */
export const setPriceRequestSchema = z.strictObject({
  examId: z.uuid(),
  price: moneySchema,
});
export type SetPriceRequest = z.infer<typeof setPriceRequestSchema>;

export const priceItemListQuerySchema = pageQuerySchema.extend({
  examId: z.uuid().optional(),
  current: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .default(true),
});
export type PriceItemListQuery = z.infer<typeof priceItemListQuerySchema>;

export interface PriceTableView {
  readonly id: string;
  readonly name: string;
  readonly isDefault: boolean;
}

export interface PriceItemView {
  readonly id: string;
  readonly priceTableId: string;
  readonly examId: string;
  readonly price: string;
  readonly validFrom: string;
  readonly validTo: string | null;
}
