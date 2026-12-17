import {
  createCredentialRequestSchema,
  verifyCredentialRequestSchema,
  type VerifyCredentialRequest,
} from '@taxon/shared';
import { z } from 'zod';
import { credentialsMessages as m } from './messages';

/** Valores crus do cadastro. Os textos vazios viram ausência ou são validados pelo shared. */
const valoresCadastro = z.object({
  membershipId: z.string().min(1, m.professionalRequired),
  council: z.string(),
  uf: z.string().min(1, m.ufRequired),
  number: z.string().min(1, m.numberRequired),
  title: z.string(),
});
export type CredentialFormValues = z.input<typeof valoresCadastro>;

/** O formulário é convertido e validado pelo schema do shared, o mesmo da API. */
export const createCredentialFormSchema = valoresCadastro
  .transform((v): z.input<typeof createCredentialRequestSchema> => ({
    membershipId: v.membershipId,
    council: v.council,
    uf: v.uf,
    number: v.number,
    title: v.title.trim() === '' ? undefined : v.title,
  }))
  .pipe(createCredentialRequestSchema);

const valoresVerificacao = z.object({ validUntil: z.string() });
export type VerifyFormValues = z.input<typeof valoresVerificacao>;

/** Validade vazia vai à API como `null`: a credencial vale sem vencimento. */
export const verifyCredentialFormSchema = valoresVerificacao
  .transform((v): VerifyCredentialRequest => ({
    validUntil: v.validUntil.trim() === '' ? null : v.validUntil,
  }))
  .pipe(verifyCredentialRequestSchema);
