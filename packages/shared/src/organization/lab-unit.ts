import { z } from 'zod';
import { cnpjSchema } from './cnpj.js';
import { addressSchema, phoneSchema, type Address } from './contact.js';

/** Sem hífen: o código da unidade compõe o código da amostra `{UNIDADE}-{AAMMDD}-{seq}`. */
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{1,10}$/);
const name = z.string().trim().min(1).max(100);
const opcionais = {
  cnpj: cnpjSchema.nullable().optional(),
  crmvRegistration: z.string().trim().min(1).max(50).nullable().optional(),
  address: addressSchema.nullable().optional(),
  phone: phoneSchema.nullable().optional(),
};

/** Corpo de `POST /lab-units` (PLANEJAMENTO §15). Código único no tenant e imutável. */
export const createLabUnitRequestSchema = z.strictObject({ code, name, ...opcionais });
export type CreateLabUnitRequest = z.infer<typeof createLabUnitRequestSchema>;

/** Corpo de `PATCH /lab-units/:id`. Sem código: ele já está nos códigos das amostras. */
export const updateLabUnitRequestSchema = z
  .strictObject({ name: name.optional(), ...opcionais, isActive: z.boolean().optional() })
  .refine((corpo) => Object.keys(corpo).length > 0);
export type UpdateLabUnitRequest = z.infer<typeof updateLabUnitRequestSchema>;

export interface LabUnitView {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly cnpj: string | null;
  readonly crmvRegistration: string | null;
  readonly address: Address | null;
  readonly phone: string | null;
  readonly isActive: boolean;
}
