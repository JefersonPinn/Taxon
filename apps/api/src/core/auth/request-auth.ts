import type { ProfileGrant } from '@taxon/shared';
import type { Request } from 'express';

/** Quem está chamando, preenchido pelo AuthGuard a partir do token e do banco. */
export interface RequestAuth {
  readonly userId: string;
  readonly tenantId: string;
  readonly membershipId: string;
  readonly grants: readonly ProfileGrant[];
  readonly mfaEnabled: boolean;
}

export type AuthenticatedRequest = Request & { auth: RequestAuth };
