import axe from 'axe-core';
import { expect } from 'vitest';

export interface FakeRequest {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
  readonly authorization: string | null;
}

export interface FakeResponse {
  readonly status: number;
  readonly body?: unknown;
}

export type Handler = (req: FakeRequest) => FakeResponse;

/** Respostas em sequência para a mesma rota (a última se repete). */
export const sequence = (...respostas: FakeResponse[]): Handler => {
  let i = 0;
  return () => respostas[Math.min(i++, respostas.length - 1)] ?? { status: 500 };
};

export const problem = (status: number, code: string, title: string): FakeResponse => ({
  status,
  body: { type: 'about:blank', status, code, title },
});

/**
 * `fetch` falso que responde por `MÉTODO /caminho` (com query), sem o prefixo `/api`.
 * Rota não prevista responde 404, e cada chamada fica registrada em `calls`.
 */
export function fakeApi(routes: Record<string, Handler>) {
  const calls: FakeRequest[] = [];
  const fetch = (url: string, init?: RequestInit): Promise<Response> => {
    const method = init?.method ?? 'GET';
    const path = url.replace(/^\/api/, '');
    const headers = new Headers(init?.headers);
    const req: FakeRequest = {
      method,
      path,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      authorization: headers.get('Authorization'),
    };
    calls.push(req);
    const handler = routes[`${method} ${path}`];
    const res = handler === undefined ? { status: 404 } : handler(req);
    const corpo = res.body === undefined ? null : JSON.stringify(res.body);
    return Promise.resolve(new Response(res.status === 204 ? null : corpo, { status: res.status }));
  };
  return { fetch, calls };
}

/** Acessibilidade (RN-UI-06): nenhuma violação séria ou crítica. */
export async function expectAccessible(container: Element): Promise<void> {
  const { violations } = await axe.run(container);
  const graves = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(graves.map((v) => v.id)).toEqual([]);
}
