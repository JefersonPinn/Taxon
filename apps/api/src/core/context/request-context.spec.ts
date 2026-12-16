import { describe, expect, it } from 'vitest';
import { RequestContext } from './request-context.js';

const ATOR = {
  userId: '0190a000-0000-7000-8000-000000000001',
  tenantId: '0190a000-0000-7000-8000-000000000002',
  membershipId: '0190a000-0000-7000-8000-000000000003',
};
const DECISAO = { permission: 'order.read', grantingProfiles: [], scopesUsed: [] } as const;

describe('RequestContext — contexto da requisição', () => {
  it('guarda ator e decisão de autorização só dentro da própria requisição', async () => {
    const ctx = new RequestContext();
    const base = { requestId: 'r1', ip: undefined, userAgent: undefined };

    const dentro = await ctx.run({ ...base }, async () => {
      ctx.setActor(ATOR);
      await Promise.resolve();
      ctx.setAuthorization(DECISAO);
      return ctx.current();
    });
    const vizinha = ctx.run({ ...base, requestId: 'r2' }, () => ctx.current());

    expect(dentro).toMatchObject({ requestId: 'r1', actor: ATOR, authorization: DECISAO });
    expect(vizinha).toEqual({ ...base, requestId: 'r2' });
  });

  it('fora de uma requisição não há contexto e nada é gravado', () => {
    const ctx = new RequestContext();

    ctx.setActor(ATOR);
    ctx.setAuthorization(DECISAO);

    expect(ctx.current()).toBeUndefined();
  });
});
