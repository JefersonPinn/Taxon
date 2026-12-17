import { describe, expect, it } from 'vitest';
import { orderScope } from './order-scope.js';

describe('escopo do pedido', () => {
  it('vale nas unidades de origem e de processamento, na clínica e na filial', () => {
    expect(
      orderScope({
        originLabUnitId: 'u-origem',
        processingLabUnitId: 'u-processamento',
        clinicId: 'c1',
        clinicBranchId: 'f1',
      }),
    ).toEqual({
      labUnitIds: ['u-origem', 'u-processamento'],
      clinicId: 'c1',
      clinicBranchId: 'f1',
    });
  });
});
