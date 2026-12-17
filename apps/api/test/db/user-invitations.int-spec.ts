import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectDbError } from '../support/db/errors.js';
import { DbFixtures } from '../support/db/fixtures.js';
import {
  asAppInTenant,
  createTestDatabase,
  type TestDatabase,
} from '../support/db/test-database.js';

interface Achado {
  tenant_id: string;
  invitation_id: string;
  email: string;
  member_type: string;
  status: string;
}

describe('[RN-IDN-08] convites de usuário no banco', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let n = 0;

  const hash = () => (n++).toString(16).padStart(64, '0');

  const convidar = async (tenant: string, extra: Record<string, unknown> = {}) => {
    const id = uuidv7();
    const tokenHash = hash();
    const colunas = {
      tenant_id: tenant,
      id,
      email: `pessoa${String(n)}@lab.com`,
      member_type: 'LAB',
      token_hash: tokenHash,
      invited_by: await f.user(),
      ...extra,
    };
    const nomes = Object.keys(colunas);
    await db.owner.query(
      `INSERT INTO user_invitations (${nomes.join(', ')})
       VALUES (${nomes.map((_, i) => `$${String(i + 1)}`).join(', ')})`,
      Object.values(colunas),
    );
    return { id, tokenHash };
  };

  const buscar = (tokenHash: string) =>
    asAppInTenant(db.owner, null, async (app) => {
      const { rows } = await app.query<Achado>('SELECT * FROM auth_invitation_by_token($1)', [
        tokenHash,
      ]);
      return rows;
    });

  beforeAll(async () => {
    db = await createTestDatabase();
    f = new DbFixtures(db.owner);
  });

  afterAll(async () => {
    await db.drop();
  });

  it('acha o convite pelo hash do token sem tenant no contexto', async () => {
    const tenant = await f.tenant();
    const { id, tokenHash } = await convidar(tenant, { email: 'Fulana@Lab.com' });

    expect(await buscar(tokenHash)).toEqual([
      {
        tenant_id: tenant,
        invitation_id: id,
        email: 'Fulana@Lab.com',
        member_type: 'LAB',
        status: 'PENDENTE',
      },
    ]);
  });

  it.each([
    ['EXPIRADO', { expires_at: new Date(Date.UTC(2020, 0, 1)) }],
    ['REVOGADO', { revoked_at: new Date(Date.UTC(2020, 0, 1)) }],
  ])('o status %s é calculado pelo relógio e pelas colunas do banco', async (status, extra) => {
    const { tokenHash } = await convidar(await f.tenant(), extra);

    expect((await buscar(tokenHash)).map((c) => c.status)).toEqual([status]);
  });

  it('token desconhecido não acha nada', async () => {
    expect(await buscar('f'.repeat(64))).toEqual([]);
  });

  it('a validade padrão é de 7 dias a partir do relógio do banco', async () => {
    const { id } = await convidar(await f.tenant());

    const { rows } = await db.owner.query<{ dias: number }>(
      `SELECT round(extract(epoch FROM expires_at - created_at) / 86400)::int AS dias
         FROM user_invitations WHERE id = $1`,
      [id],
    );
    expect(rows).toEqual([{ dias: 7 }]);
  });

  it('o hash do token é único em toda a plataforma', async () => {
    const { tokenHash } = await convidar(await f.tenant());

    await expectDbError(convidar(await f.tenant(), { token_hash: tokenHash }), {
      code: '23505',
    });
  });

  it('convite não pode estar aceito e revogado ao mesmo tempo', async () => {
    const quando = new Date(Date.UTC(2026, 0, 1));

    await expectDbError(
      convidar(await f.tenant(), {
        accepted_at: quando,
        accepted_by: await f.user(),
        revoked_at: quando,
      }),
      { code: '23514' },
    );
  });

  it('o papel da aplicação não lê convites sem tenant no contexto (RLS)', async () => {
    await convidar(await f.tenant());

    const linhas = await asAppInTenant(db.owner, null, async (app) => {
      const { rowCount } = await app.query('SELECT 1 FROM user_invitations');
      return rowCount;
    });

    expect(linhas).toBe(0);
  });

  it('é SECURITY DEFINER com search_path fixo e não é executável por PUBLIC', async () => {
    const { rows } = await db.owner.query<{
      prosecdef: boolean;
      proconfig: string[] | null;
      publico: boolean;
    }>(
      `SELECT p.prosecdef, p.proconfig,
              has_function_privilege('public', p.oid, 'EXECUTE') AS publico
         FROM pg_proc p WHERE p.proname = 'auth_invitation_by_token'`,
    );

    expect(rows).toEqual([
      { prosecdef: true, proconfig: ['search_path=pg_catalog, public'], publico: false },
    ]);
  });
});
