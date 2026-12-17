import { z } from 'zod';
import type { ScopeType } from '../domain/enums.js';
import {
  PERMISSION_AUDIENCES,
  PERMISSION_CODES,
  type PermissionAudience,
  type PermissionCode,
} from '../permissions/catalog.js';

const name = z.string().trim().min(1).max(100);
const permissions = z
  .array(z.enum(PERMISSION_CODES as [PermissionCode, ...PermissionCode[]]))
  .min(1)
  .refine((lista) => new Set(lista).size === lista.length);

/** Corpo de `POST /profiles` (PLANEJAMENTO §6.2). A audiência não muda depois. */
export const createProfileRequestSchema = z.strictObject({
  name,
  audience: z.enum(PERMISSION_AUDIENCES),
  permissions,
});
export type CreateProfileRequest = z.infer<typeof createProfileRequestSchema>;

/** Corpo de `PATCH /profiles/:id`; as permissões têm rota própria. */
export const updateProfileRequestSchema = z
  .strictObject({ name: name.optional(), isActive: z.boolean().optional() })
  .refine((corpo) => Object.keys(corpo).length > 0);
export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;

/** Corpo de `PUT /profiles/:id/permissions`: a lista inteira substitui a anterior. */
export const replaceProfilePermissionsRequestSchema = z.strictObject({ permissions });
export type ReplaceProfilePermissionsRequest = z.infer<
  typeof replaceProfilePermissionsRequestSchema
>;

export interface ProfileView {
  readonly id: string;
  readonly name: string;
  readonly audience: PermissionAudience;
  readonly templateKey: string | null;
  readonly isActive: boolean;
  readonly permissions: readonly PermissionCode[];
}

const profileId = z.uuid();

/** Corpo de `POST /memberships/:id/profiles`: o perfil e o escopo em que ele vale. */
export const assignProfileRequestSchema = z.discriminatedUnion('scopeType', [
  z.strictObject({ profileId, scopeType: z.literal('TENANT') }),
  z.strictObject({ profileId, scopeType: z.literal('LAB_UNIT'), labUnitId: z.uuid() }),
  z.strictObject({ profileId, scopeType: z.literal('CLINIC'), clinicId: z.uuid() }),
  z.strictObject({ profileId, scopeType: z.literal('CLINIC_BRANCH'), clinicBranchId: z.uuid() }),
]);
export type AssignProfileRequest = z.infer<typeof assignProfileRequestSchema>;

export interface MembershipProfileView {
  readonly id: string;
  readonly profileId: string;
  readonly profileName: string;
  readonly scopeType: ScopeType;
  readonly labUnitId: string | null;
  readonly clinicId: string | null;
  readonly clinicBranchId: string | null;
}
