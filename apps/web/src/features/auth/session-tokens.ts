import type { AuthResponse } from '@taxon/shared';
import type { ApiClient, TokenSource } from '@/lib/api/client';

export interface SessionTokens extends TokenSource {
  set(token: string | null): void;
}

/**
 * Access token só em memória (PLANEJAMENTO §5.2), renovado pelo refresh em cookie httpOnly.
 * Renovações simultâneas viram uma só: o refresh é rotativo, e reusar o mesmo cookie
 * derruba a família de sessões. Refresh recusado encerra a sessão (`onExpired`).
 */
export function createSessionTokens(anonymous: ApiClient, onExpired: () => void): SessionTokens {
  let token: string | null = null;
  let emAndamento: Promise<string | null> | null = null;

  return {
    current: () => token,
    set: (novo) => {
      token = novo;
    },
    renew: () => {
      emAndamento ??= anonymous
        .request<AuthResponse>('POST', '/auth/refresh')
        .then((r) => (r.step === 'DONE' ? r.accessToken : null))
        .catch(() => null)
        .then((novo) => {
          token = novo;
          emAndamento = null;
          if (novo === null) {
            onExpired();
          }
          return novo;
        });
      return emAndamento;
    },
  };
}
