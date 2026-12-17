import type {
  AssignProfileRequest,
  MemberView,
  MembershipProfileView,
  RecordStatus,
  UpdateMembershipRequest,
} from '@taxon/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

export const assignmentKeys = {
  of: (membershipId: string) => [...usersKeys.all, 'profiles', membershipId] as const,
};

export function useAssignments(membershipId: string) {
  const { api } = useSession();
  return useQuery({
    queryKey: assignmentKeys.of(membershipId),
    queryFn: () =>
      api.request<readonly MembershipProfileView[]>('GET', `/memberships/${membershipId}/profiles`),
  });
}

export function useAssignProfile(membershipId: string) {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: AssignProfileRequest) =>
      api.request<MembershipProfileView>('POST', `/memberships/${membershipId}/profiles`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: assignmentKeys.of(membershipId) }),
  });
}

export function useRemoveAssignment(membershipId: string) {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.request<undefined>('DELETE', `/memberships/${membershipId}/profiles/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: assignmentKeys.of(membershipId) }),
  });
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
