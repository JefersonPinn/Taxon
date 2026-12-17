import { describe, expect, it } from 'vitest';
import { fakeApi, problem, sequence } from '../../test/fake-api';
import { ApiError, createApiClient, type TokenSource } from './client';

const tokens = (inicial: string | null, renovado: string | null = null) => {
  let atual = inicial;
  let renovacoes = 0;
  const source: TokenSource = {
    current: () => atual,
    renew: () => {
      renovacoes += 1;
      atual = renovado;
      return Promise.resolve(renovado);
    },
  };
  return { source, renovacoes: () => renovacoes };
};

describe('createApiClient', () => {
  it('envia o access token e o corpo em JSON para /api', async () => {
    const api = fakeApi({ 'POST /species': () => ({ status: 201, body: { id: '1' } }) });
    const cliente = createApiClient(tokens('t1').source, api.fetch);

    const criado = await cliente.request('POST', '/species', { commonName: 'Cão' });

    expect(criado).toEqual({ id: '1' });
    expect(api.calls).toEqual([
      { method: 'POST', path: '/species', body: { commonName: 'Cão' }, authorization: 'Bearer t1' },
    ]);
  });

  it('sem sessão, não envia Authorization', async () => {
    const api = fakeApi({ 'GET /me': () => ({ status: 200, body: {} }) });

    await createApiClient(tokens(null).source, api.fetch).request('GET', '/me');

    expect(api.calls[0]?.authorization).toBeNull();
  });

  it('com token vencido (401), renova uma vez e repete a requisição', async () => {
    const api = fakeApi({
      'GET /me': sequence(problem(401, 'UNAUTHENTICATED', 'x'), { status: 200, body: { ok: 1 } }),
    });
    const t = tokens('velho', 'novo');

    const resposta = await createApiClient(t.source, api.fetch).request('GET', '/me');

    expect(resposta).toEqual({ ok: 1 });
    expect(t.renovacoes()).toBe(1);
    expect(api.calls.map((c) => c.authorization)).toEqual(['Bearer velho', 'Bearer novo']);
  });

  it('sem renovação possível, devolve o 401 como ApiError', async () => {
    const api = fakeApi({ 'GET /me': () => problem(401, 'UNAUTHENTICATED', 'Faça login.') });

    const erro = createApiClient(tokens('velho', null).source, api.fetch).request('GET', '/me');

    await expect(erro).rejects.toEqual(new ApiError(401, 'UNAUTHENTICATED', 'Faça login.'));
    expect(api.calls).toHaveLength(1);
  });

  it('401 sem sessão (senha errada) não tenta renovar', async () => {
    const api = fakeApi({ 'POST /auth/login': () => problem(401, 'INVALID_CREDENTIALS', 'x') });
    const t = tokens(null, 'novo');

    await expect(
      createApiClient(t.source, api.fetch).request('POST', '/auth/login', {}),
    ).rejects.toBeInstanceOf(ApiError);
    expect(t.renovacoes()).toBe(0);
  });

  it('traduz problem+json no erro com status, código e mensagem ao usuário', async () => {
    const api = fakeApi({
      'POST /species': () =>
        problem(409, 'SPECIES_NAME_TAKEN', 'Já existe uma espécie com esse nome.'),
    });

    const erro = await createApiClient(tokens('t').source, api.fetch)
      .request('POST', '/species', {})
      .catch((e: unknown) => e);

    expect(erro).toMatchObject({
      status: 409,
      code: 'SPECIES_NAME_TAKEN',
      message: 'Já existe uma espécie com esse nome.',
    });
  });

  it('resposta de erro sem problem+json vira mensagem genérica', async () => {
    const api = fakeApi({ 'GET /x': () => ({ status: 502 }) });

    await expect(
      createApiClient(tokens('t').source, api.fetch).request('GET', '/x'),
    ).rejects.toEqual(new ApiError(502, 'HTTP_ERROR', 'Algo deu errado. Tente de novo.'));
  });

  it('204 devolve undefined', async () => {
    const api = fakeApi({ 'POST /auth/logout': () => ({ status: 204 }) });

    expect(
      await createApiClient(tokens('t').source, api.fetch).request('POST', '/auth/logout'),
    ).toBe(undefined);
  });

  it('falha de rede vira ApiError de rede', async () => {
    const quebrado = () => Promise.reject(new TypeError('failed to fetch'));

    await expect(
      createApiClient(tokens('t').source, quebrado).request('GET', '/me'),
    ).rejects.toEqual(
      new ApiError(0, 'NETWORK_ERROR', 'Não foi possível falar com o servidor. Tente de novo.'),
    );
  });
});
