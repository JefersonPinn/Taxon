import type { CreateSpeciesRequest, Page, SpeciesView, UpdateSpeciesRequest } from '@taxon/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';

const PAGE_SIZE = 50;

/** Fábrica de query keys da feature (CLAUDE.md §9). */
export const speciesKeys = {
  all: ['species'] as const,
  list: () => [...speciesKeys.all, 'list'] as const,
};

export function useSpeciesList() {
  const { api } = useSession();
  return useInfiniteQuery({
    queryKey: speciesKeys.list(),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api.request<Page<SpeciesView>>(
        'GET',
        `/species?limit=${String(PAGE_SIZE)}${pageParam === null ? '' : `&cursor=${pageParam}`}`,
      ),
    getNextPageParam: (ultima) => ultima.nextCursor,
  });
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
