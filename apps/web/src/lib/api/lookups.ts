import type {
  AnalyteView,
  ClinicBranchView,
  ClinicView,
  ExamView,
  LabUnitView,
  MemberView,
  PriceTableView,
  ProfileView,
  SampleTypeView,
  SpeciesView,
  TutorView,
} from '@taxon/shared';
import type { QueryKey } from '@tanstack/react-query';
import { useAllPages } from './all-pages';

/**
 * Listas completas para selects e nomes exibidos. A chave fica sob o prefixo do cadastro
 * (`['species', 'all']`), então salvar no cadastro também invalida a lista de seleção.
 * Opção faltando faria o formulário trocar o valor salvo sem aviso.
 */
function useLookup<T>(queryKey: QueryKey, path: string, enabled = true) {
  const query = useAllPages<T>(queryKey, path, enabled);
  return { ...query, items: query.data ?? [] };
}

export const useAllSpecies = () => useLookup<SpeciesView>(['species', 'all'], '/species');
export const useAllAnalytes = () => useLookup<AnalyteView>(['analytes', 'all'], '/analytes');
export const useAllSampleTypes = () =>
  useLookup<SampleTypeView>(['sample-types', 'all'], '/sample-types');
export const useAllTutors = () => useLookup<TutorView>(['tutors', 'all'], '/tutors');
/** `GET /clinics` exige `clinic.manage`. */
export const useAllClinics = (enabled: boolean) =>
  useLookup<ClinicView>(['clinics', 'all'], '/clinics', enabled);
/** `GET /price-tables` exige `price_table.manage`. */
export const useAllPriceTables = (enabled: boolean) =>
  useLookup<PriceTableView>(['price-tables', 'all'], '/price-tables', enabled);
/** `GET /profiles` exige `profile.manage`. */
export const useAllProfiles = (enabled: boolean) =>
  useLookup<ProfileView>(['profiles', 'all'], '/profiles', enabled);
/** `GET /users` exige `user.manage`. */
export const useAllMembers = (enabled: boolean) =>
  useLookup<MemberView>(['users', 'all'], '/users', enabled);
/** `GET /lab-units` exige `lab_unit.manage`. */
export const useAllLabUnits = (enabled: boolean) =>
  useLookup<LabUnitView>(['lab-units', 'all'], '/lab-units', enabled);
/** Filiais de uma clínica (`clinic.manage`); sem clínica escolhida, não consulta. */
export const useAllBranches = (clinicId: string) =>
  useLookup<ClinicBranchView>(
    ['clinics', 'branches', clinicId, 'all'],
    `/clinics/${clinicId}/branches`,
    clinicId !== '',
  );
export const useAllExams = () => useLookup<ExamView>(['exams', 'all'], '/exams');
