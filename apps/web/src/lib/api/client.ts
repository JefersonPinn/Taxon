/** Erro da API já traduzido: `message` é o texto para o usuário (título do problem+json). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** De onde vem o access token (só em memória) e como renová-lo pelo refresh em cookie. */
export interface TokenSource {
  current(): string | null;
  renew(): Promise<string | null>;
}

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface ApiClient {
  request<T>(method: HttpMethod, path: string, body?: unknown): Promise<T>;
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

const FALHA_DE_REDE = 'Não foi possível falar com o servidor. Tente de novo.';
const ERRO_GENERICO = 'Algo deu errado. Tente de novo.';

const textoOuNada = (corpo: object, campo: 'code' | 'title'): string | undefined =>
  campo in corpo && typeof (corpo as Record<string, unknown>)[campo] === 'string'
    ? String((corpo as Record<string, unknown>)[campo])
    : undefined;

async function ler<T>(resposta: Response): Promise<T> {
  const texto = await resposta.text();
  const corpo: unknown = texto === '' ? undefined : JSON.parse(texto);
  if (resposta.ok) {
    // Fronteira: o contrato de resposta é o tipo do shared que a própria API devolve.
    return corpo as T;
  }
  const problema = typeof corpo === 'object' && corpo !== null ? corpo : {};
  throw new ApiError(
    resposta.status,
    textoOuNada(problema, 'code') ?? 'HTTP_ERROR',
    textoOuNada(problema, 'title') ?? ERRO_GENERICO,
  );
}

/**
 * Cliente da API (`/api`, mesma origem: o refresh vai em cookie httpOnly). Com sessão e
 * resposta 401, renova o token uma vez e repete a requisição.
 */
export function createApiClient(tokens: TokenSource, doFetch: Fetch): ApiClient {
  async function enviar(
    method: HttpMethod,
    path: string,
    body: unknown,
    token: string | null,
  ): Promise<Response> {
    const headers: Record<string, string> = {};
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (token !== null) {
      headers.Authorization = `Bearer ${token}`;
    }
    try {
      return await doFetch(`/api${path}`, {
        method,
        headers,
        credentials: 'same-origin',
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    } catch {
      throw new ApiError(0, 'NETWORK_ERROR', FALHA_DE_REDE);
    }
  }

  return {
    async request<T>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
      const token = tokens.current();
      let resposta = await enviar(method, path, body, token);
      if (resposta.status === 401 && token !== null) {
        const novo = await tokens.renew();
        if (novo !== null) {
          resposta = await enviar(method, path, body, novo);
        }
      }
      return await ler<T>(resposta);
    },
  };
}
