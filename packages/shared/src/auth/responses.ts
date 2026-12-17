import type { ProfileGrant } from '../permissions/authorize.js';

/** Laboratório oferecido na escolha após o login (vários vínculos). */
export interface TenantOption {
  readonly tenantId: string;
  readonly name: string;
  readonly memberType: string;
}

/**
 * Resposta das rotas de login (`/auth/login`, `/auth/mfa/verify`, `/auth/switch-tenant`,
 * `/auth/refresh`). Em `DONE`, o refresh vai só no cookie httpOnly, nunca no corpo.
 */
export type AuthResponse =
  | { readonly step: 'DONE'; readonly accessToken: string; readonly tenantId: string }
  | { readonly step: 'MFA'; readonly token: string }
  | {
      readonly step: 'SELECT_TENANT';
      readonly token: string;
      readonly tenants: readonly TenantOption[];
    };

/** `GET /me`: quem está na sessão, vínculos e permissões efetivas (PLANEJAMENTO §6). */
export interface MeView {
  readonly user: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly mfaEnabled: boolean;
  };
  readonly tenantId: string;
  readonly membershipId: string | null;
  readonly supportGrantId?: string;
  readonly memberships: readonly {
    readonly tenantId: string;
    readonly membershipId: string;
    readonly tenantName: string;
  }[];
  /** Mesmo formato que o `can()` recebe: o front decide como o backend (RN-PRM-08). */
  readonly grants: readonly ProfileGrant[];
}
