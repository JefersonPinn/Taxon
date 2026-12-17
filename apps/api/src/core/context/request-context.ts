import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import type { PermissionCode, ProfileGrant, ProfileId, ScopeGrant } from '@taxon/shared';

export interface RequestActor {
  readonly userId: string;
  readonly tenantId: string;
  /** `null` no acesso de suporte (RN-IDN-06), identificado pela concessão. */
  readonly membershipId: string | null;
  readonly supportGrantId?: string;
  /** Perfis com escopo do ator: as transições conferem permissões além da do endpoint. */
  readonly grants?: readonly ProfileGrant[];
}

/** O que o PermissionGuard decidiu: base da atribuição na auditoria (PLANEJAMENTO §6.5). */
export interface RequestAuthorization {
  readonly permission: PermissionCode;
  readonly grantingProfiles: readonly { readonly id: ProfileId; readonly name: string }[];
  readonly scopesUsed: readonly ScopeGrant[];
}

export interface RequestContextStore {
  readonly requestId: string;
  readonly ip: string | undefined;
  readonly userAgent: string | undefined;
  actor?: RequestActor;
  authorization?: RequestAuthorization;
}

/**
 * Contexto da requisição em AsyncLocalStorage: aberto no início de cada requisição e
 * completado pelos guards. Casos de uso e a auditoria leem daqui, nunca do request HTTP.
 */
@Injectable()
export class RequestContext {
  private readonly storage = new AsyncLocalStorage<RequestContextStore>();

  run<T>(store: RequestContextStore, fn: () => T): T {
    return this.storage.run(store, fn);
  }

  current(): RequestContextStore | undefined {
    return this.storage.getStore();
  }

  setActor(actor: RequestActor): void {
    const store = this.current();
    if (store !== undefined) {
      store.actor = actor;
    }
  }

  setAuthorization(authorization: RequestAuthorization): void {
    const store = this.current();
    if (store !== undefined) {
      store.authorization = authorization;
    }
  }
}
