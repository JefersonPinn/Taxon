import type { AuthResponse, MeView } from '@taxon/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createApiClient, type ApiClient } from '@/lib/api/client';
import { createSessionTokens } from './session-tokens';

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

export type SessionState =
  | { readonly status: 'loading' }
  | { readonly status: 'anonymous' }
  | { readonly status: 'authenticated'; readonly me: MeView };

type Done = Extract<AuthResponse, { step: 'DONE' }>;

interface SessionValue {
  readonly state: SessionState;
  /** Cliente autenticado: renova o token pelo cookie quando ele vence. */
  readonly api: ApiClient;
  /** Cliente sem token, para as etapas do login. */
  readonly anonymousApi: ApiClient;
  readonly start: (done: Done) => Promise<void>;
  readonly switchTenant: (tenantId: string) => Promise<void>;
  readonly logout: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

const ANONIMO: SessionState = { status: 'anonymous' };

interface Clientes {
  readonly anonymousApi: ApiClient;
  readonly api: ApiClient;
  readonly tokens: ReturnType<typeof createSessionTokens>;
}

/**
 * Sessão no navegador (PLANEJAMENTO §5.2): o access token fica só em memória e o refresh
 * em cookie httpOnly. Ao abrir a página, o refresh recupera a sessão. Trocar de
 * laboratório ou sair limpa o cache, para nenhum dado de um laboratório aparecer no outro.
 * Os clientes são criados uma vez (o `fetch` não muda durante a vida do app).
 */
export function SessionProvider({
  fetch,
  children,
}: {
  readonly fetch: Fetch;
  readonly children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const [{ anonymousApi, api, tokens }] = useState((): Clientes => {
    const anonimo = createApiClient(
      { current: () => null, renew: () => Promise.resolve(null) },
      fetch,
    );
    const store = createSessionTokens(anonimo, () => {
      setState(ANONIMO);
    });
    return { anonymousApi: anonimo, api: createApiClient(store, fetch), tokens: store };
  });

  const carregarMe = useCallback(async () => {
    const me = await api.request<MeView>('GET', '/me');
    setState({ status: 'authenticated', me });
  }, [api]);

  const start = useCallback(
    async (done: Done) => {
      tokens.set(done.accessToken);
      queryClient.clear();
      await carregarMe();
    },
    [tokens, carregarMe, queryClient],
  );

  const switchTenant = useCallback(
    async (tenantId: string) => {
      const r = await anonymousApi.request<AuthResponse>('POST', '/auth/switch-tenant', {
        tenantId,
      });
      if (r.step === 'DONE') {
        await start(r);
      }
    },
    [anonymousApi, start],
  );

  const logout = useCallback(async () => {
    await anonymousApi.request('POST', '/auth/logout').catch(() => undefined);
    tokens.set(null);
    queryClient.clear();
    setState(ANONIMO);
  }, [anonymousApi, tokens, queryClient]);

  useEffect(() => {
    void tokens
      .renew()
      .then((novo) => (novo === null ? undefined : carregarMe()))
      .catch(() => {
        setState(ANONIMO);
      });
  }, [tokens, carregarMe]);

  const value = useMemo(
    () => ({ state, api, anonymousApi, start, switchTenant, logout }),
    [state, api, anonymousApi, start, switchTenant, logout],
  );
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionValue {
  const sessao = useContext(SessionContext);
  if (sessao === null) {
    throw new Error('useSession fora do SessionProvider');
  }
  return sessao;
}

/** Sessão aberta: só dentro das telas autenticadas. */
export function useMe(): MeView {
  const { state } = useSession();
  if (state.status !== 'authenticated') {
    throw new Error('useMe sem sessão aberta');
  }
  return state.me;
}
