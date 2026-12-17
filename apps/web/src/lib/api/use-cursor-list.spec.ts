import { describe, expect, it } from 'vitest';
import { listPath } from './use-cursor-list';

describe('URL da lista por cursor', () => {
  it('primeira página só com o limite', () => {
    expect(listPath('/species', {}, null)).toBe('/species?limit=50');
  });

  it('filtros preenchidos vão antes do cursor; vazios e indefinidos ficam de fora', () => {
    expect(listPath('/patients', { tutorId: 't1', clinicId: '', q: undefined }, 'c9')).toBe(
      '/patients?limit=50&tutorId=t1&cursor=c9',
    );
  });

  it('codifica os valores', () => {
    expect(listPath('/tutors', { q: 'ana & bia' }, null)).toBe('/tutors?limit=50&q=ana+%26+bia');
  });
});
