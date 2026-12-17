import type { Page } from '@taxon/shared';
import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';

export const PAGE_SIZE = 50;

/**
 * Lista paginada por cursor (`?limit=50[&filtros][&cursor=]`). Filtro `undefined` ou vazio não
 * vai na URL. A chave deve incluir os filtros, para cada combinação ter seu cache.
 */
export function useCursorList<T>(
  queryKey: QueryKey,
  path: string,
  filters: Readonly<Record<string, string | undefined>> = {},
) {
  const { api } = useSession();
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api.request<Page<T>>('GET', listPath(path, filters, pageParam)),
    getNextPageParam: (ultima) => ultima.nextCursor,
  });
  return { ...query, items: query.data?.pages.flatMap((p) => p.items) ?? [] };
}

export function listPath(
  path: string,
  filters: Readonly<Record<string, string | undefined>>,
  cursor: string | null,
): string {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== '') params.set(k, v);
  }
  if (cursor !== null) params.set('cursor', cursor);
  return `${path}?${params.toString()}`;
}
