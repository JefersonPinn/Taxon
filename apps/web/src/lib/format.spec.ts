import { describe, expect, it } from 'vitest';
import { formatIsoDate } from './format';

describe('data declarada (sem hora)', () => {
  it('exibe em pt-BR como foi declarada, sem deslocar pelo fuso', () => {
    expect(formatIsoDate('2024-01-01')).toBe('01/01/2024');
    expect(formatIsoDate('2023-12-31')).toBe('31/12/2023');
  });
});
