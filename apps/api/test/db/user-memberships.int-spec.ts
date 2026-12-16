import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DbFixtures } from '../support/db/fixtures.js';
import {
  asAppInTenant,
  createTestDatabase,
  type TestDatabase,
} from '../support/db/test-database.js';

interface Vinculo {
  tenant_id: string;
  membership_id: string;
  member_type: string;
  tenant_name: string;
}

describe('[RN-IDN-02] vínculos do usuário para a escolha do laboratório', () => {
  let db: TestDatabase;
  let f: DbFixtures;

  const listar = (userId: string) =>
    asAppInTenant(db.owner, null, async (app) => {
      const { rows } = await app.query<Vinculo>(
        'SELECT * FROM auth_user_memberships($1) ORDER BY tenant_name',
        [userId],
      );
      return rows;
    });

  const vincular = async (tenant: string, userId: string, tipo = 'LAB') => {
    const id = uuidv7();
    await db.owner.query(
      'INSERT INTO memberships (tenant_id, id, user_id, member_type) VALUES ($1, $2, $3, $4)',
      [tenant, id, userId, tipo],
    );
    return id;
  };

  beforeAll(async () => {
    db = await createTestDatabase();
    f = new DbFixtures(db.owner);
  });

  afterAll(async () => {
    await db.drop();
  });

  it('lista os vínculos ativos do usuário em todos os tenants, sem tenant no contexto', async () => {
    const usuario = await f.user();
    const a = await f.tenant({ trade_name: 'Lab Alfa' });
    const b = await f.tenant({ trade_name: 'Lab Beta' });
    const va = await vincular(a, usuario);
    const vb = await vincular(b, usuario, 'CLINIC');

    expect(await listar(usuario)).toEqual([
      { tenant_id: a, membership_id: va, member_type: 'LAB', tenant_name: 'Lab Alfa' },
      { tenant_id: b, membership_id: vb, member_type: 'CLINIC', tenant_name: 'Lab Beta' },
    ]);
  });

  it('omite vínculo inativo e tenant inativo', async () => {
    const usuario = await f.user();
    const ativo = await f.tenant({ trade_name: 'Ativo' });
    const vinculoInativo = await f.tenant();
    const tenantInativo = await f.tenant({ status: 'INATIVO' });
    await vincular(ativo, usuario);
    const vi = await vincular(vinculoInativo, usuario);
    await db.owner.query("UPDATE memberships SET status = 'INATIVO' WHERE id = $1", [vi]);
    await vincular(tenantInativo, usuario);

    expect((await listar(usuario)).map((v) => v.tenant_name)).toEqual(['Ativo']);
  });

  it('não lista vínculos de outros usuários', async () => {
    const usuario = await f.user();
    const outro = await f.user();
    await vincular(await f.tenant(), outro);

    expect(await listar(usuario)).toEqual([]);
  });

  it('o papel da aplicação continua sem ler memberships sem tenant no contexto (RLS)', async () => {
    const usuario = await f.user();
    await vincular(await f.tenant(), usuario);

    const linhas = await asAppInTenant(db.owner, null, async (app) => {
      const { rowCount } = await app.query('SELECT 1 FROM memberships WHERE user_id = $1', [
        usuario,
      ]);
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
         FROM pg_proc p WHERE p.proname = 'auth_user_memberships'`,
    );

    expect(rows).toEqual([
      { prosecdef: true, proconfig: ['search_path=pg_catalog, public'], publico: false },
    ]);
  });
});
