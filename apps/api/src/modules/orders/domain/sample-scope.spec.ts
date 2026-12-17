import { describe, expect, it } from 'vitest';
import { sampleScope } from './sample-scope.js';

describe('escopo da amostra', () => {
  it('vale na unidade informada, na clínica e na filial do pedido', () => {
    expect(sampleScope('u1', { clinicId: 'c1', clinicBranchId: 'f1' })).toEqual({
      labUnitIds: ['u1'],
      clinicId: 'c1',
      clinicBranchId: 'f1',
    });
  });
});
