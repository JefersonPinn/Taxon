import { assignProfileRequestSchema, SCOPE_TYPES, type AssignProfileRequest } from '@taxon/shared';
import { z } from 'zod';
import { usersMessages as m } from './messages';

const valores = z
  .object({
    profileId: z.string().min(1),
    scopeType: z.enum(SCOPE_TYPES),
    labUnitId: z.string(),
    clinicId: z.string(),
    clinicBranchId: z.string(),
  })
  .superRefine((v, ctx) => {
    const exigido = (campo: 'labUnitId' | 'clinicId' | 'clinicBranchId') => {
      if (v[campo] === '') ctx.addIssue({ code: 'custom', path: [campo], message: m.required });
    };
    if (v.scopeType === 'LAB_UNIT') exigido('labUnitId');
    if (v.scopeType === 'CLINIC') exigido('clinicId');
    if (v.scopeType === 'CLINIC_BRANCH') {
      exigido('clinicId');
      exigido('clinicBranchId');
    }
  });
export type AssignmentFormValues = z.input<typeof valores>;

/** Só o alvo do escopo escolhido vai à API, validado pelo schema do shared. */
export const assignmentFormSchema = valores
  .transform((v): z.input<typeof assignProfileRequestSchema> => {
    switch (v.scopeType) {
      case 'TENANT':
        return { profileId: v.profileId, scopeType: 'TENANT' };
      case 'LAB_UNIT':
        return { profileId: v.profileId, scopeType: 'LAB_UNIT', labUnitId: v.labUnitId };
      case 'CLINIC':
        return { profileId: v.profileId, scopeType: 'CLINIC', clinicId: v.clinicId };
      case 'CLINIC_BRANCH':
        return {
          profileId: v.profileId,
          scopeType: 'CLINIC_BRANCH',
          clinicBranchId: v.clinicBranchId,
        };
    }
  })
  .pipe(assignProfileRequestSchema);

export type { AssignProfileRequest };
