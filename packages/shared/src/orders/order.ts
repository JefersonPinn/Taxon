import { z } from 'zod';
import {
  ORDER_PRIORITIES,
  ORDER_STATUSES,
  type OrderItemStatus,
  type OrderPriority,
  type OrderStatus,
} from '../domain/enums.js';
import { pageQuerySchema } from '../pagination.js';

/**
 * Corpo de `POST /orders` pelo laboratório (PLANEJAMENTO §8.2 e §15). O preço não vem do
 * cliente: é congelado da tabela da clínica ou da padrão. A unidade de processamento é escolhida
 * por quem abre o pedido (o front preenche quando há uma só).
 */
export const createOrderRequestSchema = z.strictObject({
  clinicId: z.uuid(),
  clinicBranchId: z.uuid(),
  patientId: z.uuid(),
  requestingVetUserId: z.uuid(),
  processingLabUnitId: z.uuid(),
  priority: z.enum(ORDER_PRIORITIES).default('ROTINA'),
  clinicalHistory: z.string().trim().min(1).max(2000).nullable().optional(),
  examIds: z
    .array(z.uuid())
    .min(1)
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length, {
      error: 'O mesmo exame aparece mais de uma vez no pedido.',
    }),
});
export type CreateOrderRequest = z.infer<typeof createOrderRequestSchema>;

/** Motivo obrigatório para cancelar (PLANEJAMENTO §8.2). */
export const cancelOrderRequestSchema = z.strictObject({
  reason: z.string().trim().min(1).max(500),
});
export type CancelOrderRequest = z.infer<typeof cancelOrderRequestSchema>;

/** Quem só enxerga uma unidade precisa filtrar por ela (escopo da permissão). */
export const orderListQuerySchema = pageQuerySchema.extend({
  status: z.enum(ORDER_STATUSES).optional(),
  clinicId: z.uuid().optional(),
  labUnitId: z.uuid().optional(),
});
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;

export interface OrderItemView {
  readonly id: string;
  readonly examId: string;
  readonly examName: string;
  /** Preço congelado na criação, texto com 2 casas. */
  readonly unitPrice: string;
  readonly status: OrderItemStatus;
  readonly dueAt: string | null;
  readonly cancelReason: string | null;
}

export interface OrderView {
  readonly id: string;
  readonly orderNumber: number;
  readonly status: OrderStatus;
  readonly priority: OrderPriority;
  readonly clinicId: string;
  readonly clinicBranchId: string;
  readonly patientId: string;
  readonly requestingVetUserId: string;
  readonly createdBy: string;
  readonly originLabUnitId: string;
  readonly processingLabUnitId: string;
  readonly clinicalHistory: string | null;
  readonly validatedAt: string | null;
  readonly cancelReason: string | null;
  readonly createdAt: string;
  readonly items: readonly OrderItemView[];
}
