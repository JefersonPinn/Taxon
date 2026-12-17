import { z } from 'zod';
import { BILLING_MODES, HEADER_MODES, type BillingMode, type HeaderMode } from '../domain/enums.js';
import { cnpjSchema } from './cnpj.js';
import { addressSchema, emailSchema, phoneSchema, type Address } from './contact.js';

const texto = (max: number) => z.string().trim().min(1).max(max);
const billingMode = z.enum(BILLING_MODES);
const headerMode = z.enum(HEADER_MODES);
const naoVazio = (corpo: object) => Object.keys(corpo).length > 0;

const clinica = {
  legalName: texto(200),
  tradeName: texto(200),
  cnpj: cnpjSchema.nullable().optional(),
};

/** Corpo de `POST /clinics` (PLANEJAMENTO §7.2). Logo e tabela de preço entram com seus cadastros. */
export const createClinicRequestSchema = z.strictObject({
  ...clinica,
  billingMode: billingMode.default('CONSOLIDATED'),
  defaultHeaderMode: headerMode.default('LAB_DEFAULT'),
});
export type CreateClinicRequest = z.infer<typeof createClinicRequestSchema>;

export const updateClinicRequestSchema = z
  .strictObject({
    legalName: clinica.legalName.optional(),
    tradeName: clinica.tradeName.optional(),
    cnpj: clinica.cnpj,
    billingMode: billingMode.optional(),
    defaultHeaderMode: headerMode.optional(),
    /** Tabela própria da clínica; nula usa a padrão do laboratório (PLANEJAMENTO §2). */
    priceTableId: z.uuid().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine(naoVazio);
export type UpdateClinicRequest = z.infer<typeof updateClinicRequestSchema>;

export interface ClinicView {
  readonly id: string;
  readonly legalName: string;
  readonly tradeName: string;
  readonly cnpj: string | null;
  readonly billingMode: BillingMode;
  readonly defaultHeaderMode: HeaderMode;
  readonly priceTableId: string | null;
  readonly isActive: boolean;
}

const filial = {
  cnpj: cnpjSchema.nullable().optional(),
  address: addressSchema.nullable().optional(),
  phone: phoneSchema.nullable().optional(),
  email: emailSchema.nullable().optional(),
  /** Nulo herda o `defaultHeaderMode` da clínica (PLANEJAMENTO §10.4). */
  headerMode: headerMode.nullable().optional(),
};

/** Corpo de `POST /clinics/:clinicId/branches`; a clínica vem da rota e não muda depois. */
export const createClinicBranchRequestSchema = z.strictObject({ name: texto(100), ...filial });
export type CreateClinicBranchRequest = z.infer<typeof createClinicBranchRequestSchema>;

export const updateClinicBranchRequestSchema = z
  .strictObject({ name: texto(100).optional(), ...filial, isActive: z.boolean().optional() })
  .refine(naoVazio);
export type UpdateClinicBranchRequest = z.infer<typeof updateClinicBranchRequestSchema>;

export interface ClinicBranchView {
  readonly id: string;
  readonly clinicId: string;
  readonly name: string;
  readonly cnpj: string | null;
  readonly address: Address | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly headerMode: HeaderMode | null;
  readonly isActive: boolean;
}
