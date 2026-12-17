import type { CreatedInvitationView, CreateInvitationRequest, InvitationView } from '@taxon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useCursorList } from '@/lib/api/use-cursor-list';

/** Fábrica de query keys da feature (CLAUDE.md §9). */
export const invitationsKeys = {
  all: ['invitations'] as const,
  list: () => [...invitationsKeys.all, 'list'] as const,
};

export function useInvitationsList() {
  return useCursorList<InvitationView>(invitationsKeys.list(), '/invitations');
}

export function useCreateInvitation() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateInvitationRequest) =>
      api.request<CreatedInvitationView>('POST', '/invitations', body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: invitationsKeys.all }),
  });
}

export function useRevokeInvitation() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.request<InvitationView>('POST', `/invitations/${id}/revoke`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: invitationsKeys.all }),
  });
}
