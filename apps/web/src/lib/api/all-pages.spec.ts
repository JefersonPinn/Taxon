import { describe, expect, it } from 'vitest';
import { fetchAllPages } from './all-pages';

describe('lista completa para seleção (todas as páginas)', () => {
  it('segue o cursor até o fim e junta os itens em ordem', async () => {
    const paginas: Record<string, { items: string[]; nextCursor: string | null }> = {
      '/tutors?limit=50': { items: ['a', 'b'], nextCursor: 'b' },
      '/tutors?limit=50&cursor=b': { items: ['c'], nextCursor: 'c' },
      '/tutors?limit=50&cursor=c': { items: [], nextCursor: null },
    };
    const pedidos: string[] = [];

    const itens = await fetchAllPages<string>((path) => {
      pedidos.push(path);
      const p = paginas[path];
      return p === undefined ? Promise.reject(new Error(path)) : Promise.resolve(p);
    }, '/tutors');

    expect(itens).toEqual(['a', 'b', 'c']);
    expect(pedidos).toEqual([
      '/tutors?limit=50',
      '/tutors?limit=50&cursor=b',
      '/tutors?limit=50&cursor=c',
    ]);
  });
});
