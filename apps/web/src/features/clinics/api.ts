import type {
  ClinicBranchView,
  ClinicView,
  CreateClinicBranchRequest,
  CreateClinicRequest,
  UpdateClinicBranchRequest,
  UpdateClinicRequest,
} from '@taxon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useCursorList } from '@/lib/api/use-cursor-list';

/** Fábrica de query keys da feature (CLAUDE.md §9). */
export const clinicKeys = {
  all: ['clinics'] as const,
  list: () => [...clinicKeys.all, 'list'] as const,
  branches: (clinicId: string) => [...clinicKeys.all, 'branches', clinicId] as const,
};

export function useClinicList() {
  return useCursorList<ClinicView>(clinicKeys.list(), '/clinics');
}

export function useBranchList(clinicId: string) {
  return useCursorList<ClinicBranchView>(
    clinicKeys.branches(clinicId),
    `/clinics/${clinicId}/branches`,
  );
}

export function useSaveClinic() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      input:
        | { readonly id: null; readonly body: CreateClinicRequest }
        | { readonly id: string; readonly body: UpdateClinicRequest },
    ) =>
      input.id === null
        ? api.request<ClinicView>('POST', '/clinics', input.body)
        : api.request<ClinicView>('PATCH', `/clinics/${input.id}`, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: clinicKeys.all }),
  });
}

export function useSaveBranch(clinicId: string) {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      input:
        | { readonly id: null; readonly body: CreateClinicBranchRequest }
        | { readonly id: string; readonly body: UpdateClinicBranchRequest },
    ) =>
      input.id === null
        ? api.request<ClinicBranchView>('POST', `/clinics/${clinicId}/branches`, input.body)
        : api.request<ClinicBranchView>(
            'PATCH',
            `/clinics/${clinicId}/branches/${input.id}`,
            input.body,
          ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: clinicKeys.all }),
  });
}
