import { z } from 'zod';
import type { CredentialStatus } from '../domain/enums.js';
import { BRAZILIAN_STATES } from '../organization/contact.js';
import { pageQuerySchema } from '../pagination.js';

/** Credencial profissional (PLANEJAMENTO §4.2): conselho, UF e número não mudam depois. */
export const createCredentialRequestSchema = z.strictObject({
  membershipId: z.uuid(),
  council: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,10}$/)
    .default('CRMV'),
  uf: z.string().trim().toUpperCase().pipe(z.enum(BRAZILIAN_STATES)),
  number: z
    .string()
    .transform((v) => v.replace(/[\s.\-/]/g, '').toUpperCase())
    .pipe(z.string().regex(/^[0-9A-Z]{1,20}$/)),
  title: z.string().trim().min(1).max(100).optional(),
});
export type CreateCredentialRequest = z.infer<typeof createCredentialRequestSchema>;

/** Sem `validUntil` (ou `null`), a credencial vale sem data de vencimento. */
export const verifyCredentialRequestSchema = z.strictObject({
  validUntil: z.iso.date().nullable().optional(),
});
export type VerifyCredentialRequest = z.infer<typeof verifyCredentialRequestSchema>;

export const suspendCredentialRequestSchema = z.strictObject({
  reason: z.string().trim().min(15).max(1000),
});
export type SuspendCredentialRequest = z.infer<typeof suspendCredentialRequestSchema>;

export const credentialListQuerySchema = pageQuerySchema.extend({
  membershipId: z.uuid().optional(),
});
export type CredentialListQuery = z.infer<typeof credentialListQuerySchema>;

/** Status gravados; `EXPIRADA` só aparece na leitura, quando a validade passou. */
export type StoredCredentialStatus = Exclude<CredentialStatus, 'EXPIRADA'>;
export type CredentialAction = 'VERIFY' | 'SUSPEND';

/**
 * Ciclo da credencial (RN-PRM-12). Verificar de novo uma credencial verificada renova a
 * validade; suspender serve também para recusar uma pendente.
 */
export function nextCredentialStatus(
  current: StoredCredentialStatus,
  action: CredentialAction,
): StoredCredentialStatus | null {
  if (action === 'VERIFY') {
    return 'VERIFICADA';
  }
  return current === 'SUSPENSA' ? null : 'SUSPENSA';
}

export interface CredentialView {
  readonly id: string;
  readonly membershipId: string;
  readonly userId: string;
  /** Nome do profissional: quem verifica credenciais não precisa de `user.manage` para vê-lo. */
  readonly userName: string;
  readonly council: string;
  readonly uf: string;
  readonly number: string;
  readonly title: string | null;
  readonly status: CredentialStatus;
  readonly verifiedAt: string | null;
  readonly validUntil: string | null;
}
