import { describe, expect, it } from 'vitest';
import { MembershipUnavailableError, NoActiveMembershipError } from './errors.js';
import {
  chooseMembership,
  nextStepAfterAuthentication,
  type ActiveMembership,
} from './login-step.js';

const vinculo = (tenantId: string): ActiveMembership => ({
  tenantId,
  membershipId: `m-${tenantId}`,
  memberType: 'LAB',
  tenantName: `Lab ${tenantId}`,
});

describe('[RN-IDN-02] etapa seguinte à autenticação', () => {
  it('sem vínculo ativo, recusa com NO_ACTIVE_MEMBERSHIP', () => {
    expect(() => nextStepAfterAuthentication([])).toThrow(NoActiveMembershipError);
  });

  it('com um único vínculo, emite a sessão nele direto', () => {
    expect(nextStepAfterAuthentication([vinculo('A')])).toEqual({
      kind: 'ISSUE',
      membership: vinculo('A'),
    });
  });

  it('com vários vínculos, pede a escolha do laboratório', () => {
    expect(nextStepAfterAuthentication([vinculo('A'), vinculo('B')])).toEqual({
      kind: 'SELECT',
      memberships: [vinculo('A'), vinculo('B')],
    });
  });
});

describe('[RN-IDN-02] escolha do vínculo', () => {
  it('devolve o vínculo do tenant escolhido', () => {
    expect(chooseMembership([vinculo('A'), vinculo('B')], 'B')).toEqual(vinculo('B'));
  });

  it('recusa tenant sem vínculo ativo com MEMBERSHIP_UNAVAILABLE', () => {
    expect(() => chooseMembership([vinculo('A')], 'B')).toThrow(MembershipUnavailableError);
  });
});

describe('erros do login', () => {
  it('têm código estável e categoria', () => {
    expect(new NoActiveMembershipError()).toMatchObject({
      code: 'NO_ACTIVE_MEMBERSHIP',
      kind: 'FORBIDDEN',
    });
    expect(new MembershipUnavailableError()).toMatchObject({
      code: 'MEMBERSHIP_UNAVAILABLE',
      kind: 'FORBIDDEN',
    });
  });
});
