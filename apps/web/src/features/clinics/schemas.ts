import {
  BILLING_MODES,
  createClinicBranchRequestSchema,
  createClinicRequestSchema,
  HEADER_MODES,
  updateClinicBranchRequestSchema,
  updateClinicRequestSchema,
} from '@taxon/shared';
import { z } from 'zod';

/** Texto opcional: vazio vai à API como `null`. */
const ouNulo = (v: string) => (v.trim() === '' ? null : v);

/** Valores crus do formulário de clínica (o mesmo formato para cadastrar e editar). */
const valoresClinica = z.object({
  legalName: z.string(),
  tradeName: z.string(),
  cnpj: z.string(),
  billingMode: z.enum(BILLING_MODES),
  defaultHeaderMode: z.enum(HEADER_MODES),
  isActive: z.boolean(),
  priceTableId: z.string(),
});
export type ClinicFormValues = z.input<typeof valoresClinica>;

/** O formulário é convertido e validado pelos schemas do shared, os mesmos da API. */
export const createClinicFormSchema = valoresClinica
  .transform((v): z.input<typeof createClinicRequestSchema> => ({
    legalName: v.legalName,
    tradeName: v.tradeName,
    cnpj: ouNulo(v.cnpj),
    billingMode: v.billingMode,
    defaultHeaderMode: v.defaultHeaderMode,
  }))
  .pipe(createClinicRequestSchema);

/** A tabela de preço só entra no corpo quando quem edita tem `price_table.manage`. */
export function updateClinicFormSchema(comTabelaPreco: boolean) {
  return valoresClinica
    .transform((v): z.input<typeof updateClinicRequestSchema> => ({
      legalName: v.legalName,
      tradeName: v.tradeName,
      cnpj: ouNulo(v.cnpj),
      billingMode: v.billingMode,
      defaultHeaderMode: v.defaultHeaderMode,
      isActive: v.isActive,
      ...(comTabelaPreco ? { priceTableId: ouNulo(v.priceTableId) } : {}),
    }))
    .pipe(updateClinicRequestSchema);
}

/**
 * Valores crus do formulário de filial. O endereço é um grupo: só vai à API quando algum dos
 * seus campos está preenchido, e aí os obrigatórios são validados pelo `addressSchema`.
 */
const valoresFilial = z.object({
  name: z.string(),
  cnpj: z.string(),
  phone: z.string(),
  email: z.string(),
  headerMode: z.union([z.literal(''), z.enum(HEADER_MODES)]),
  isActive: z.boolean(),
  address: z.object({
    cep: z.string(),
    street: z.string(),
    number: z.string(),
    complement: z.string(),
    district: z.string(),
    city: z.string(),
    uf: z.string(),
  }),
});
export type BranchFormValues = z.input<typeof valoresFilial>;

const endereco = (e: BranchFormValues['address']) =>
  Object.values(e).some((campo) => campo.trim() !== '')
    ? { ...e, complement: ouNulo(e.complement) }
    : null;

export const createBranchFormSchema = valoresFilial
  .transform((v): z.input<typeof createClinicBranchRequestSchema> => ({
    name: v.name,
    cnpj: ouNulo(v.cnpj),
    address: endereco(v.address),
    phone: ouNulo(v.phone),
    email: ouNulo(v.email),
    headerMode: v.headerMode === '' ? null : v.headerMode,
  }))
  .pipe(createClinicBranchRequestSchema);

export const updateBranchFormSchema = valoresFilial
  .transform((v): z.input<typeof updateClinicBranchRequestSchema> => ({
    name: v.name,
    cnpj: ouNulo(v.cnpj),
    address: endereco(v.address),
    phone: ouNulo(v.phone),
    email: ouNulo(v.email),
    headerMode: v.headerMode === '' ? null : v.headerMode,
    isActive: v.isActive,
  }))
  .pipe(updateClinicBranchRequestSchema);
