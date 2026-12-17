import type {
  CreateCredentialRequest,
  CredentialView,
  SuspendCredentialRequest,
  VerifyCredentialRequest,
} from '@taxon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useCursorList } from '@/lib/api/use-cursor-list';

/** Fábrica de query keys da feature (CLAUDE.md §9). */
export const credentialKeys = {
  all: ['credentials'] as const,
  list: () => [...credentialKeys.all, 'list'] as const,
};

export function useCredentialList() {
  return useCursorList<CredentialView>(credentialKeys.list(), '/credentials');
}

export function useCreateCredential() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateCredentialRequest) =>
      api.request<CredentialView>('POST', '/credentials', body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: credentialKeys.list() }),
  });
}

export function useVerifyCredential() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { readonly id: string; readonly body: VerifyCredentialRequest }) =>
      api.request<CredentialView>('POST', `/credentials/${input.id}/verify`, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: credentialKeys.list() }),
  });
}

export function useSuspendCredential() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { readonly id: string; readonly body: SuspendCredentialRequest }) =>
      api.request<CredentialView>('POST', `/credentials/${input.id}/suspend`, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: credentialKeys.list() }),
  });
}
