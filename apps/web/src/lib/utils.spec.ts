import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
  it('junta classes ignorando valores falsos', () => {
    expect(cn('a', false, undefined, 'b')).toBe('a b');
  });

  it('em conflito de utilitários Tailwind, mantém o último', () => {
    expect(cn('p-2 text-sm', 'p-4')).toBe('text-sm p-4');
  });
});
