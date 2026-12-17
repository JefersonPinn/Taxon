import type { CreateReferenceRangeRequest, ReferenceRangeView } from '@taxon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useCursorList } from '@/lib/api/use-cursor-list';

export interface RangeFilters {
  readonly analyteId: string;
  readonly speciesId: string;
  readonly onlyCurrent: boolean;
}

export const rangeKeys = {
  all: ['reference-ranges'] as const,
  list: (f: RangeFilters) => [...rangeKeys.all, 'list', f] as const,
};

export function useRangeList(f: RangeFilters) {
  return useCursorList<ReferenceRangeView>(rangeKeys.list(f), '/reference-ranges', {
    analyteId: f.analyteId,
    speciesId: f.speciesId,
    current: f.onlyCurrent ? 'true' : undefined,
  });
}

export function useCreateRange() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateReferenceRangeRequest) =>
      api.request<ReferenceRangeView>('POST', '/reference-ranges', body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: rangeKeys.all }),
  });
}
