import type { ClinicBranchId, ClinicId, LabUnitId, ResourceScope } from '@taxon/shared';

/** Escopo da amostra para as permissões: a unidade onde ela está (ou chega), clínica e filial. */
export const sampleScope = (
  labUnitId: string,
  order: { readonly clinicId: string; readonly clinicBranchId: string },
): ResourceScope => ({
  labUnitIds: [labUnitId as LabUnitId],
  clinicId: order.clinicId as ClinicId,
  clinicBranchId: order.clinicBranchId as ClinicBranchId,
});
