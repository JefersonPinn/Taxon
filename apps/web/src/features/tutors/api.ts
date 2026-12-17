import type { CreateTutorRequest, TutorView, UpdateTutorRequest } from '@taxon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useCursorList } from '@/lib/api/use-cursor-list';

/** Fábrica de query keys da feature (CLAUDE.md §9). */
export const tutorKeys = {
  all: ['tutors'] as const,
  list: () => [...tutorKeys.all, 'list'] as const,
};

export function useTutorsList() {
  return useCursorList<TutorView>(tutorKeys.list(), '/tutors');
}

export function useSaveTutor() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      input:
        | { readonly id: null; readonly body: CreateTutorRequest }
        | { readonly id: string; readonly body: UpdateTutorRequest },
    ) =>
      input.id === null
        ? api.request<TutorView>('POST', '/tutors', input.body)
        : api.request<TutorView>('PATCH', `/tutors/${input.id}`, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tutorKeys.all }),
  });
}
