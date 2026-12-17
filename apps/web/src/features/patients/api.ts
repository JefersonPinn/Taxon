import type { CreatePatientRequest, PatientView, UpdatePatientRequest } from '@taxon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useCursorList } from '@/lib/api/use-cursor-list';

/** Fábrica de query keys da feature (CLAUDE.md §9). Opções de formulário ficam fora de `all`. */
export const patientKeys = {
  all: ['patients'] as const,
  list: () => [...patientKeys.all, 'list'] as const,
};

export function usePatientsList() {
  return useCursorList<PatientView>(patientKeys.list(), '/patients');
}

export function useSavePatient() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      input:
        | { readonly id: null; readonly body: CreatePatientRequest }
        | { readonly id: string; readonly body: UpdatePatientRequest },
    ) =>
      input.id === null
        ? api.request<PatientView>('POST', '/patients', input.body)
        : api.request<PatientView>('PATCH', `/patients/${input.id}`, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: patientKeys.all }),
  });
}
