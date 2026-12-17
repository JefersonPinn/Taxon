import type { CreateSpeciesRequest, SpeciesView, UpdateSpeciesRequest } from '@taxon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useCursorList } from '@/lib/api/use-cursor-list';

/** Fábrica de query keys da feature (CLAUDE.md §9). */
export const speciesKeys = {
  all: ['species'] as const,
  list: () => [...speciesKeys.all, 'list'] as const,
};

export function useSpeciesList() {
  return useCursorList<SpeciesView>(speciesKeys.list(), '/species');
}

export function useSaveSpecies() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      input:
        | { readonly id: null; readonly body: CreateSpeciesRequest }
        | { readonly id: string; readonly body: UpdateSpeciesRequest },
    ) =>
      input.id === null
        ? api.request<SpeciesView>('POST', '/species', input.body)
        : api.request<SpeciesView>('PATCH', `/species/${input.id}`, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: speciesKeys.all }),
  });
}
