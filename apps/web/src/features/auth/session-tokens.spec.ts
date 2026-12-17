import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from '@/lib/api/client';
import { fakeApi, problem, sequence } from '../../test/fake-api';
import { createSessionTokens } from './session-tokens';

const anonimo = (fetch: ReturnType<typeof fakeApi>['fetch']) =>
  createApiClient({ current: () => null, renew: () => Promise.resolve(null) }, fetch);

describe('createSessionTokens', () => {
  it('renovações simultâneas usam um único refresh (o refresh é rotativo)', async () => {
    const api = fakeApi({
      'POST /auth/refresh': () => ({
        status: 200,
        body: { step: 'DONE', accessToken: 'novo', tenantId: 'l' },
      }),
    });
    const tokens = createSessionTokens(anonimo(api.fetch), () => undefined);

    const [a, b] = await Promise.all([tokens.renew(), tokens.renew()]);

    expect([a, b, tokens.current()]).toEqual(['novo', 'novo', 'novo']);
    expect(api.calls).toHaveLength(1);
  });

  it('depois de concluída, uma nova renovação chama o refresh de novo', async () => {
    const api = fakeApi({
      'POST /auth/refresh': sequence(
        { status: 200, body: { step: 'DONE', accessToken: 't1', tenantId: 'l' } },
        { status: 200, body: { step: 'DONE', accessToken: 't2', tenantId: 'l' } },
      ),
    });
    const tokens = createSessionTokens(anonimo(api.fetch), () => undefined);

    await tokens.renew();

    expect(await tokens.renew()).toBe('t2');
  });

  it('refresh recusado apaga o token e avisa que a sessão acabou', async () => {
    const api = fakeApi({ 'POST /auth/refresh': () => problem(401, 'UNAUTHENTICATED', 'x') });
    const acabou = vi.fn();
    const tokens = createSessionTokens(anonimo(api.fetch), acabou);
    tokens.set('velho');

    expect(await tokens.renew()).toBeNull();
    expect(tokens.current()).toBeNull();
    expect(acabou).toHaveBeenCalledOnce();
  });
});
