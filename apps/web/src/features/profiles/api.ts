import type {
  CreateProfileRequest,
  ProfileView,
  ReplaceProfilePermissionsRequest,
  UpdateProfileRequest,
} from '@taxon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useCursorList } from '@/lib/api/use-cursor-list';

export const profileKeys = {
  all: ['profiles'] as const,
  list: () => [...profileKeys.all, 'list'] as const,
};

export function useProfileList() {
  return useCursorList<ProfileView>(profileKeys.list(), '/profiles');
}

export type SaveProfileInput =
  | { readonly id: null; readonly body: CreateProfileRequest }
  | {
      readonly id: string;
      readonly changes: UpdateProfileRequest | null;
      readonly permissions: ReplaceProfilePermissionsRequest | null;
    };

/** Na edição, nome/situação e permissões têm rotas próprias; só vai o que mudou. */
export function useSaveProfile() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SaveProfileInput) => {
      if (input.id === null) {
        await api.request<ProfileView>('POST', '/profiles', input.body);
        return;
      }
      if (input.changes !== null) {
        await api.request<ProfileView>('PATCH', `/profiles/${input.id}`, input.changes);
      }
      if (input.permissions !== null) {
        await api.request<ProfileView>(
          'PUT',
          `/profiles/${input.id}/permissions`,
          input.permissions,
        );
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: profileKeys.all }),
  });
}
