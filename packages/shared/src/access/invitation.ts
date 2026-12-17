import { z } from 'zod';
import {
  MEMBER_TYPES,
  RECORD_STATUSES,
  type MemberType,
  type RecordStatus,
} from '../domain/enums.js';
import { emailSchema } from '../organization/contact.js';
import { assignProfileRequestSchema, type AssignProfileRequest } from './profile.js';

const chaveDaAtribuicao = (a: AssignProfileRequest): string => JSON.stringify(Object.values(a));

/** Corpo de `POST /invitations`: quem convidar e com quais perfis o vínculo nasce. */
export const createInvitationRequestSchema = z.strictObject({
  email: emailSchema,
  memberType: z.enum(MEMBER_TYPES),
  profiles: z
    .array(assignProfileRequestSchema)
    .min(1)
    .max(20)
    .refine((perfis) => new Set(perfis.map(chaveDaAtribuicao)).size === perfis.length, {
      error: 'O mesmo perfil aparece repetido no mesmo escopo.',
    }),
});
export type CreateInvitationRequest = z.infer<typeof createInvitationRequestSchema>;

/**
 * Senha nova: mínimo de 15 caracteres, sem regra de composição (NIST SP 800-63B-4 para senha
 * como único fator). O teto evita gastar argon2 com entradas enormes.
 */
export const newPasswordSchema = z.string().min(15).max(128);

const token = z.string().min(1).max(200);

/** Corpo de `POST /invitations/accept`: quem ainda não tem conta cria a sua. */
export const acceptInvitationRequestSchema = z.strictObject({
  token,
  name: z.string().trim().min(1).max(200),
  password: newPasswordSchema,
});
export type AcceptInvitationRequest = z.infer<typeof acceptInvitationRequestSchema>;

/** Corpo de `POST /invitations/accept-as-member`: quem já tem conta, logado com o mesmo e-mail. */
export const acceptInvitationAsMemberRequestSchema = z.strictObject({ token });
export type AcceptInvitationAsMemberRequest = z.infer<typeof acceptInvitationAsMemberRequestSchema>;

/** Resposta do aceite: o laboratório e o vínculo novos, para a troca de tenant. */
export interface AcceptedInvitationView {
  readonly tenantId: string;
  readonly membershipId: string;
}

export const INVITATION_STATUSES = ['PENDENTE', 'ACEITO', 'REVOGADO', 'EXPIRADO'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export interface InvitationView {
  readonly id: string;
  readonly email: string;
  readonly memberType: MemberType;
  readonly profiles: readonly AssignProfileRequest[];
  readonly status: InvitationStatus;
  readonly expiresAt: string;
  readonly createdAt: string;
}

/** Resposta da criação: o token só aparece aqui, uma vez (o banco guarda o hash). */
export interface CreatedInvitationView extends InvitationView {
  readonly token: string;
}

/** Corpo de `PATCH /users/:membershipId`: desativa ou reativa o vínculo no laboratório. */
export const updateMembershipRequestSchema = z.strictObject({ status: z.enum(RECORD_STATUSES) });
export type UpdateMembershipRequest = z.infer<typeof updateMembershipRequestSchema>;

export interface MemberView {
  readonly membershipId: string;
  readonly userId: string;
  readonly name: string;
  readonly email: string;
  readonly memberType: MemberType;
  readonly status: RecordStatus;
}
