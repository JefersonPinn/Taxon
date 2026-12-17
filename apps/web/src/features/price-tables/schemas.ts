import {
  createPriceTableRequestSchema,
  setPriceRequestSchema,
  updatePriceTableRequestSchema,
} from '@taxon/shared';
import { z } from 'zod';
import { decimalFromInput } from '@/lib/format';

const tabela = z.object({ name: z.string(), isDefault: z.boolean() });
export type PriceTableFormValues = z.input<typeof tabela>;

export const createPriceTableFormSchema = tabela
  .transform((v): z.input<typeof createPriceTableRequestSchema> => v)
  .pipe(createPriceTableRequestSchema);
export const updatePriceTableFormSchema = tabela
  .transform((v): z.input<typeof updatePriceTableRequestSchema> => v)
  .pipe(updatePriceTableRequestSchema);

const preco = z.object({ examId: z.string().min(1), price: z.string().min(1) });
export type PriceFormValues = z.input<typeof preco>;

/** Preço digitado em pt-BR vai como texto com ponto; o shared valida e fixa 2 casas. */
export const setPriceFormSchema = preco
  .transform((v): z.input<typeof setPriceRequestSchema> => ({
    examId: v.examId,
    price: decimalFromInput(v.price) ?? '',
  }))
  .pipe(setPriceRequestSchema);
