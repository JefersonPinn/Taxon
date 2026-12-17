import {
  createLabUnitRequestSchema,
  updateLabUnitRequestSchema,
  type CreateLabUnitRequest,
  type UpdateLabUnitRequest,
} from '@taxon/shared';
import { z } from 'zod';

/** Valores crus do formulário. O código só é editável no cadastro (é imutável). */
const valores = z.object({
  code: z.string(),
  name: z.string(),
  cnpj: z.string(),
  crmvRegistration: z.string(),
  phone: z.string(),
  isActive: z.boolean(),
});
export type LabUnitFormValues = z.input<typeof valores>;

/** Texto opcional: vazio vai à API como `null`. */
const ouNulo = (v: string) => (v.trim() === '' ? null : v);

/**
 * O formulário é convertido e validado pelos schemas do shared, os mesmos da API. O endereço
 * fica de fora: o formulário não o edita, e na edição a API mantém o que não é enviado.
 */
export const createLabUnitFormSchema = valores
  .transform((v): Omit<CreateLabUnitRequest, 'address'> => ({
    code: v.code,
    name: v.name,
    cnpj: ouNulo(v.cnpj),
    crmvRegistration: ouNulo(v.crmvRegistration),
    phone: ouNulo(v.phone),
  }))
  .pipe(createLabUnitRequestSchema);

export const updateLabUnitFormSchema = valores
  .transform((v): Omit<UpdateLabUnitRequest, 'address'> => ({
    name: v.name,
    cnpj: ouNulo(v.cnpj),
    crmvRegistration: ouNulo(v.crmvRegistration),
    phone: ouNulo(v.phone),
    isActive: v.isActive,
  }))
  .pipe(updateLabUnitRequestSchema);
