import {
  findPermission,
  PERMISSION_AUDIENCES,
  PERMISSIONS,
  ungrantable,
  type PermissionAudience,
  type PermissionCode,
  type ProfileGrant,
} from '@taxon/shared';
import { z } from 'zod';
import { profilesMessages as m } from './messages';

const valores = z.object({
  name: z.string().trim().min(1).max(100),
  audience: z.enum(PERMISSION_AUDIENCES),
  isActive: z.boolean(),
  permissions: z.array(z.string()),
});
export type ProfileFormValues = z.input<typeof valores>;

export interface ProfileFormOutput {
  readonly name: string;
  readonly audience: PermissionAudience;
  readonly isActive: boolean;
  readonly permissions: readonly PermissionCode[];
}

export const permissionsOf = (audience: PermissionAudience) =>
  PERMISSIONS.filter((p) => p.audience === audience);

/**
 * Só valem as permissões do público escolhido (trocar o público descarta as outras). Não deixa
 * acrescentar o que quem concede não pode conceder (RN-PRM-11, mesma regra da API).
 */
export function profileFormSchema(
  grants: readonly ProfileGrant[],
  originais: readonly PermissionCode[],
) {
  return valores
    .transform((v): ProfileFormOutput => ({
      ...v,
      permissions: permissionsOf(v.audience)
        .map((p) => p.code)
        .filter((c) => v.permissions.includes(c)),
    }))
    .superRefine((v, ctx) => {
      if (v.permissions.length === 0) {
        ctx.addIssue({ code: 'custom', path: ['permissions'], message: m.permissionsRequired });
        return;
      }
      const negadas = ungrantable(
        grants,
        v.permissions.filter((c) => !originais.includes(c)),
      );
      if (negadas.length > 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['permissions'],
          message: m.cannotGrantList(negadas.map((c) => findPermission(c).description)),
        });
      }
    });
}
