import { z } from 'zod';
import { ORDER_STATUSES } from '../domain/enums.js';
import { pageQuerySchema } from '../pagination.js';
import { createOrderRequestSchema } from './order.js';

/** Pedido pelo portal (PLANEJAMENTO §15): a clínica não vem no corpo, sai da filial. */
export const clinicCreateOrderRequestSchema = createOrderRequestSchema.omit({ clinicId: true });
export type ClinicCreateOrderRequest = z.infer<typeof clinicCreateOrderRequestSchema>;

/** O portal lista só o que o usuário alcança; filtrar por clínica ou unidade não se aplica. */
export const clinicOrderListQuerySchema = pageQuerySchema.extend({
  status: z.enum(ORDER_STATUSES).optional(),
});
export type ClinicOrderListQuery = z.infer<typeof clinicOrderListQuerySchema>;

/** Listas de apoio que dependem da filial do pedido (vets aptos, exames com preço). */
export const branchOptionsQuerySchema = z.strictObject({ clinicBranchId: z.uuid() });
export type BranchOptionsQuery = z.infer<typeof branchOptionsQuerySchema>;

export interface NamedOption {
  readonly id: string;
  readonly name: string;
}

export interface BranchOption extends NamedOption {
  readonly clinicId: string;
}

export interface VetOption {
  readonly userId: string;
  readonly name: string;
}

/** Exame ativo com o preço vigente da tabela da clínica (ou da padrão), texto com 2 casas. */
export interface PricedExamOption extends NamedOption {
  readonly code: string;
  readonly price: string;
}
