import type { ClinicBranchId, ClinicId, LabUnitId, ResourceScope } from '@taxon/shared';

/**
 * Escopo do pedido para as permissões (PLANEJAMENTO §6.2): vale nas unidades de origem e de
 * processamento, na clínica e na filial.
 */
export const orderScope = (o: {
  readonly originLabUnitId: string;
  readonly processingLabUnitId: string;
  readonly clinicId: string;
  readonly clinicBranchId: string;
}): ResourceScope => ({
  labUnitIds: [o.originLabUnitId as LabUnitId, o.processingLabUnitId as LabUnitId],
  clinicId: o.clinicId as ClinicId,
  clinicBranchId: o.clinicBranchId as ClinicBranchId,
});
