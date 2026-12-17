import type { AnalyteView, CreateAnalyteRequest, UpdateAnalyteRequest } from '@taxon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useCursorList } from '@/lib/api/use-cursor-list';

export const analyteKeys = {
  all: ['analytes'] as const,
  list: () => [...analyteKeys.all, 'list'] as const,
};

export function useAnalyteList() {
  return useCursorList<AnalyteView>(analyteKeys.list(), '/analytes');
}

export function useSaveAnalyte() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      input:
        | { readonly id: null; readonly body: CreateAnalyteRequest }
        | { readonly id: string; readonly body: UpdateAnalyteRequest },
    ) =>
      input.id === null
        ? api.request<AnalyteView>('POST', '/analytes', input.body)
        : api.request<AnalyteView>('PATCH', `/analytes/${input.id}`, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: analyteKeys.all }),
  });
}
