import { createLabUnitRequestSchema, updateLabUnitRequestSchema } from '@taxon/shared';
import { z } from 'zod';
import { addressFormSchema, addressFromForm } from '@/components/address-fieldset';

/** Valores crus do formulário. O código só é editável no cadastro (é imutável). */
const valores = z.object({
  code: z.string(),
  name: z.string(),
  cnpj: z.string(),
  crmvRegistration: z.string(),
  phone: z.string(),
  isActive: z.boolean(),
  address: addressFormSchema,
});
export type LabUnitFormValues = z.input<typeof valores>;

/** Texto opcional: vazio vai à API como `null`. */
const ouNulo = (v: string) => (v.trim() === '' ? null : v);

/** O formulário é convertido e validado pelos schemas do shared, os mesmos da API. */
export const createLabUnitFormSchema = valores
  .transform((v): z.input<typeof createLabUnitRequestSchema> => ({
    code: v.code,
    name: v.name,
    cnpj: ouNulo(v.cnpj),
    crmvRegistration: ouNulo(v.crmvRegistration),
    address: addressFromForm(v.address),
    phone: ouNulo(v.phone),
  }))
  .pipe(createLabUnitRequestSchema);

export const updateLabUnitFormSchema = valores
  .transform((v): z.input<typeof updateLabUnitRequestSchema> => ({
    name: v.name,
    cnpj: ouNulo(v.cnpj),
    crmvRegistration: ouNulo(v.crmvRegistration),
    address: addressFromForm(v.address),
    phone: ouNulo(v.phone),
    isActive: v.isActive,
  }))
  .pipe(updateLabUnitRequestSchema);
