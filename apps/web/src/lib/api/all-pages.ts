import type { Page } from '@taxon/shared';
import { useQuery, type QueryKey } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { listPath } from './use-cursor-list';

/** Percorre o cursor até o fim. Para seleções: opção faltando faria o formulário gravar errado. */
export async function fetchAllPages<T>(
  get: (path: string) => Promise<Page<T>>,
  path: string,
): Promise<T[]> {
  const itens: T[] = [];
  let cursor: string | null = null;
  do {
    const pagina: Page<T> = await get(listPath(path, {}, cursor));
    itens.push(...pagina.items);
    cursor = pagina.nextCursor;
  } while (cursor !== null);
  return itens;
}

/** Lista completa (todas as páginas) de um cadastro, para selects e nomes exibidos. */
export function useAllPages<T>(queryKey: QueryKey, path: string, enabled = true) {
  const { api } = useSession();
  return useQuery({
    queryKey,
    enabled,
    queryFn: () => fetchAllPages<T>((p) => api.request<Page<T>>('GET', p), path),
  });
}
