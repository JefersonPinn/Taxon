import { describe, expect, it } from 'vitest';
import { ageInMonths } from './age-in-months.js';

describe('[RN-RANGE-06] idade calculada na data da coleta', () => {
  it('nascido em 2024-01-15 tem 11 meses em 2025-01-14', () => {
    expect(ageInMonths('2024-01-15', '2025-01-14')).toBe(11);
  });

  it('nascido em 2024-01-15 tem 12 meses em 2025-01-15', () => {
    expect(ageInMonths('2024-01-15', '2025-01-15')).toBe(12);
  });

  it('tem 0 meses no dia do nascimento', () => {
    expect(ageInMonths('2025-03-10', '2025-03-10')).toBe(0);
  });

  it('não completa o mês enquanto o dia do nascimento não chega', () => {
    expect(ageInMonths('2025-01-31', '2025-02-28')).toBe(0);
  });

  it('rejeita coleta anterior ao nascimento', () => {
    expect(() => ageInMonths('2025-03-10', '2025-03-09')).toThrow(
      new RangeError('data anterior ao nascimento'),
    );
  });

  it.each(['15/01/2024', 'x2024-01-15', '2024-01-15T00:00:00Z'])(
    'rejeita %j por estar fora do formato AAAA-MM-DD',
    (data) => {
      expect(() => ageInMonths(data, '2025-01-15')).toThrow(
        new RangeError(`data fora do formato AAAA-MM-DD: ${data}`),
      );
    },
  );
});
