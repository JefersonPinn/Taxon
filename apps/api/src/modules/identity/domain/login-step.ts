import { MembershipUnavailableError, NoActiveMembershipError } from './errors.js';

/** Vínculo ativo de um tenant ativo, como listado na escolha do laboratório. */
export interface ActiveMembership {
  readonly tenantId: string;
  readonly membershipId: string;
  readonly memberType: string;
  readonly tenantName: string;
}

export type LoginOutcome =
  | { readonly kind: 'ISSUE'; readonly membership: ActiveMembership }
  | { readonly kind: 'SELECT'; readonly memberships: readonly ActiveMembership[] };

/** Depois da senha (e do TOTP): um vínculo → sessão direto; vários → escolha (PLANEJAMENTO §6.1). */
export function nextStepAfterAuthentication(
  memberships: readonly ActiveMembership[],
): LoginOutcome {
  const [unico, ...outros] = memberships;
  if (unico === undefined) {
    throw new NoActiveMembershipError();
  }
  return outros.length === 0
    ? { kind: 'ISSUE', membership: unico }
    : { kind: 'SELECT', memberships };
}

export function chooseMembership(
  memberships: readonly ActiveMembership[],
  tenantId: string,
): ActiveMembership {
  const escolhido = memberships.find((m) => m.tenantId === tenantId);
  if (escolhido === undefined) {
    throw new MembershipUnavailableError();
  }
  return escolhido;
}
