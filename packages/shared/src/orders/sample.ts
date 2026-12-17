import { z } from 'zod';
import {
  SAMPLE_REJECTION_REASONS,
  type SampleRejectionReason,
  type SampleStatus,
} from '../domain/enums.js';
import type { OrderView } from './order.js';

/** `{UNIDADE}-{AAMMDD}-{seq}`, sequência por unidade e dia com no mínimo 4 dígitos (§8.3). */
export const formatSampleCode = (unitCode: string, yymmdd: string, seq: number): string =>
  `${unitCode}-${yymmdd}-${String(seq).padStart(4, '0')}`;

/**
 * Um tubo recebido: tipo de amostra, exames do pedido que ele atende e a coleta declarada pela
 * clínica. O horário de recebimento é do servidor; o corpo não tem esse campo (RN-SMP-07).
 */
const receivedSampleSchema = z.strictObject({
  sampleTypeId: z.uuid(),
  orderItemIds: z
    .array(z.uuid())
    .min(1)
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length, {
      error: 'O mesmo exame aparece mais de uma vez no tubo.',
    }),
  collectedAt: z.iso.datetime({ offset: true }),
});

/** Corpo de `POST /orders/:id/samples`: unidade que recebe e os tubos. */
export const receiveSamplesRequestSchema = z.strictObject({
  labUnitId: z.uuid(),
  samples: z.array(receivedSampleSchema).min(1).max(50),
});
export type ReceiveSamplesRequest = z.infer<typeof receiveSamplesRequestSchema>;

const notesSchema = z.string().trim().min(1).max(500);

export const transferSampleRequestSchema = z.strictObject({
  toLabUnitId: z.uuid(),
  notes: notesSchema.optional(),
});
export type TransferSampleRequest = z.infer<typeof transferSampleRequestSchema>;

/** Motivo padronizado obrigatório; `OUTRO` exige descrever (RN-SMP-05). */
export const rejectSampleRequestSchema = z
  .strictObject({
    reasonCode: z.enum(SAMPLE_REJECTION_REASONS),
    notes: notesSchema.optional(),
  })
  .refine((r) => r.reasonCode !== 'OUTRO' || r.notes !== undefined, {
    path: ['notes'],
    error: 'Descreva o motivo da rejeição.',
  });
export type RejectSampleRequest = z.infer<typeof rejectSampleRequestSchema>;

export interface SampleView {
  readonly id: string;
  readonly orderId: string;
  readonly sampleTypeId: string;
  readonly sampleCode: string;
  readonly qrPayload: string;
  readonly collectedAt: string;
  readonly receivedAt: string;
  readonly receivedBy: string;
  readonly currentLabUnitId: string;
  readonly status: SampleStatus;
  readonly rejectionReasonCode: SampleRejectionReason | null;
  readonly rejectionNotes: string | null;
  readonly orderItemIds: readonly string[];
}

/** Resposta do recebimento: o pedido atualizado e as amostras criadas (etiquetas à parte). */
export interface ReceiveSamplesResponse {
  readonly order: OrderView;
  readonly samples: readonly SampleView[];
}
