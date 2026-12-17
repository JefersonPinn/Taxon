import type { CreateExamRequest, ExamView, UpdateExamRequest } from '@taxon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useCursorList } from '@/lib/api/use-cursor-list';

/** Fábrica de query keys da feature (CLAUDE.md §9). */
export const examKeys = {
  all: ['exams'] as const,
  list: () => [...examKeys.all, 'list'] as const,
};

export function useExamList() {
  return useCursorList<ExamView>(examKeys.list(), '/exams');
}

export function useSaveExam() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      input:
        | { readonly id: null; readonly body: CreateExamRequest }
        | { readonly id: string; readonly body: UpdateExamRequest },
    ) =>
      input.id === null
        ? api.request<ExamView>('POST', '/exams', input.body)
        : api.request<ExamView>('PATCH', `/exams/${input.id}`, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: examKeys.list() }),
  });
}
