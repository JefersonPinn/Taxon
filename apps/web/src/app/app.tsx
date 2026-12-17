import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, type RouterHistory } from '@tanstack/react-router';
import { useState } from 'react';
import { z } from 'zod';
import { LoginPage } from '@/features/auth/login-page';
import { SessionProvider, useSession } from '@/features/auth/session';
import { mensagemPtBr } from '@/lib/zod-pt-br';
import { appMessages as m } from './messages';
import { createAppRouter } from './router';

z.config({ customError: mensagemPtBr });

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

export interface AppProps {
  /** Injetável nos testes; no navegador, o `fetch` nativo. */
  readonly fetch?: Fetch;
  readonly history?: RouterHistory;
}

const fetchNativo: Fetch = (input, init) => window.fetch(input, init);

export function App({ fetch = fetchNativo, history }: AppProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
      }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider fetch={fetch}>
        <Portao history={history} />
      </SessionProvider>
    </QueryClientProvider>
  );
}

/** Sem sessão, o login; com sessão, as rotas autenticadas. */
function Portao({ history }: { readonly history: RouterHistory | undefined }) {
  const { state } = useSession();
  const [router] = useState(() => createAppRouter(history));
  switch (state.status) {
    case 'loading':
      return (
        <p role="status" className="p-6 text-sm text-muted-foreground">
          {m.loading}
        </p>
      );
    case 'anonymous':
      return <LoginPage />;
    case 'authenticated':
      return <RouterProvider router={router} />;
  }
}
