import type { CreateLabUnitRequest, LabUnitView, UpdateLabUnitRequest } from '@taxon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useCursorList } from '@/lib/api/use-cursor-list';

/** Fábrica de query keys da feature (CLAUDE.md §9). */
export const labUnitKeys = {
  all: ['lab-units'] as const,
  list: () => [...labUnitKeys.all, 'list'] as const,
};

export function useLabUnitsList() {
  return useCursorList<LabUnitView>(labUnitKeys.list(), '/lab-units');
}

export function useSaveLabUnit() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      input:
        | { readonly id: null; readonly body: CreateLabUnitRequest }
        | { readonly id: string; readonly body: UpdateLabUnitRequest },
    ) =>
      input.id === null
        ? api.request<LabUnitView>('POST', '/lab-units', input.body)
        : api.request<LabUnitView>('PATCH', `/lab-units/${input.id}`, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: labUnitKeys.all }),
  });
}
