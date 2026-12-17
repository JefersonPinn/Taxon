import type {
  CreateSampleTypeRequest,
  SampleTypeView,
  UpdateSampleTypeRequest,
} from '@taxon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useCursorList } from '@/lib/api/use-cursor-list';

/** Fábrica de query keys da feature (CLAUDE.md §9). */
export const sampleTypeKeys = {
  all: ['sample-types'] as const,
  list: () => [...sampleTypeKeys.all, 'list'] as const,
};

export function useSampleTypesList() {
  return useCursorList<SampleTypeView>(sampleTypeKeys.list(), '/sample-types');
}

export function useSaveSampleType() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      input:
        | { readonly id: null; readonly body: CreateSampleTypeRequest }
        | { readonly id: string; readonly body: UpdateSampleTypeRequest },
    ) =>
      input.id === null
        ? api.request<SampleTypeView>('POST', '/sample-types', input.body)
        : api.request<SampleTypeView>('PATCH', `/sample-types/${input.id}`, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sampleTypeKeys.all }),
  });
}
