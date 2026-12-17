import {
  createInvitationRequestSchema,
  MEMBER_TYPES,
  type CreateInvitationRequest,
} from '@taxon/shared';
import { z } from 'zod';
import { invitationsMessages as m } from './messages';

/**
 * Valores crus do formulário. Um convite leva um perfil no escopo do laboratório (TENANT);
 * escopos por unidade ou clínica ficam para quando houver seleção desses cadastros.
 */
const valores = z.object({
  email: z.string().min(1, m.emailRequired),
  memberType: z.enum(MEMBER_TYPES),
  profileId: z.string().min(1, m.profileRequired),
});
export type InvitationFormValues = z.input<typeof valores>;

/** O formulário é convertido e validado pelo schema do shared, o mesmo usado pela API. */
export const createInvitationFormSchema = valores
  .transform((v): CreateInvitationRequest => ({
    email: v.email,
    memberType: v.memberType,
    profiles: [{ profileId: v.profileId, scopeType: 'TENANT' }],
  }))
  .pipe(createInvitationRequestSchema);
