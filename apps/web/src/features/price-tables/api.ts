import type {
  CreatePriceTableRequest,
  PriceItemView,
  PriceTableView,
  SetPriceRequest,
  UpdatePriceTableRequest,
} from '@taxon/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useCursorList } from '@/lib/api/use-cursor-list';

export const priceTableKeys = {
  all: ['price-tables'] as const,
  list: () => [...priceTableKeys.all, 'list'] as const,
  items: (tableId: string, onlyCurrent: boolean) =>
    [...priceTableKeys.all, 'items', tableId, onlyCurrent] as const,
};

export function usePriceTableList() {
  return useCursorList<PriceTableView>(priceTableKeys.list(), '/price-tables');
}

export function useSavePriceTable() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      input:
        | { readonly id: null; readonly body: CreatePriceTableRequest }
        | { readonly id: string; readonly body: UpdatePriceTableRequest },
    ) =>
      input.id === null
        ? api.request<PriceTableView>('POST', '/price-tables', input.body)
        : api.request<PriceTableView>('PATCH', `/price-tables/${input.id}`, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: priceTableKeys.all }),
  });
}

/** A API lista só os vigentes por padrão; `current=false` traz também os encerrados. */
export function usePriceItems(tableId: string, onlyCurrent: boolean) {
  return useCursorList<PriceItemView>(
    priceTableKeys.items(tableId, onlyCurrent),
    `/price-tables/${tableId}/items`,
    { current: onlyCurrent ? undefined : 'false' },
  );
}

export function useSetPrice(tableId: string) {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SetPriceRequest) =>
      api.request<PriceItemView>('POST', `/price-tables/${tableId}/items`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: priceTableKeys.all }),
  });
}

export function useClosePrice(tableId: string) {
  const { api } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      api.request<PriceItemView>('POST', `/price-tables/${tableId}/items/${itemId}/close`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: priceTableKeys.all }),
  });
}
