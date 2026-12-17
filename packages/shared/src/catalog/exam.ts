import { z } from 'zod';

const name = z.string().trim().min(1).max(100);
const turnaroundHours = z.number().int().min(1).max(8760);

/**
 * Multiplicador do prazo para pedido urgente, de 1 a 99.99; texto decimal como no banco
 * `numeric(4,2)`. A parte inteira começando em 1-9 já garante o mínimo de 1.
 */
const urgentFactor = z.string().regex(/^[1-9]\d?(?:\.\d{1,2})?$/);

const examAnalyteSchema = z.strictObject({
  analyteId: z.uuid(),
  section: z.string().trim().min(1).max(100).nullable().optional(),
});
export type ExamAnalyteInput = z.infer<typeof examAnalyteSchema>;

/** Composição ordenada: a posição na lista é a ordem de exibição (RN-CAT-02). */
const analytes = z
  .array(examAnalyteSchema)
  .min(1)
  .max(200)
  .refine((itens) => new Set(itens.map((i) => i.analyteId)).size === itens.length);

const code = z.string().trim().toUpperCase().min(1).max(30);

/** Corpo de `POST /exams` (PLANEJAMENTO §7.3 e §15). */
export const createExamRequestSchema = z.strictObject({
  code,
  name,
  sampleTypeId: z.uuid(),
  turnaroundHours,
  urgentFactor: urgentFactor.default('1'),
  isNotifiable: z.boolean().default(false),
  analytes,
});
export type CreateExamRequest = z.infer<typeof createExamRequestSchema>;

/** Corpo de `PATCH /exams/:id`. `analytes` substitui a composição inteira. */
export const updateExamRequestSchema = z
  .strictObject({
    code: code.optional(),
    name: name.optional(),
    sampleTypeId: z.uuid().optional(),
    turnaroundHours: turnaroundHours.optional(),
    urgentFactor: urgentFactor.optional(),
    isNotifiable: z.boolean().optional(),
    isActive: z.boolean().optional(),
    analytes: analytes.optional(),
  })
  .refine((corpo) => Object.keys(corpo).length > 0);
export type UpdateExamRequest = z.infer<typeof updateExamRequestSchema>;

export interface ExamAnalyteView {
  readonly analyteId: string;
  readonly code: string;
  readonly name: string;
  readonly section: string | null;
}

export interface ExamView {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly sampleTypeId: string;
  readonly turnaroundHours: number;
  readonly urgentFactor: string;
  readonly isNotifiable: boolean;
  readonly isActive: boolean;
  readonly analytes: readonly ExamAnalyteView[];
}
