import type { MemberView, RecordStatus, UpdateMembershipRequest } from '@taxon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useCursorList } from '@/lib/api/use-cursor-list';

/** Fábrica de query keys da feature (CLAUDE.md §9). */
export const usersKeys = {
  all: ['users'] as const,
  list: () => [...usersKeys.all, 'list'] as const,
};

export function useUsersList() {
  return useCursorList<MemberView>(usersKeys.list(), '/users');
}

export function useSetUserStatus() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { readonly membershipId: string; readonly status: RecordStatus }) => {
      const body: UpdateMembershipRequest = { status: input.status };
      return api.request<MemberView>('PATCH', `/users/${input.membershipId}`, body);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: usersKeys.all }),
  });
}
