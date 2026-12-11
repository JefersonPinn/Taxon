import type pg from 'pg';
import { APP_DB_ROLE } from './catalog.js';

/**
 * Garante o papel de banco da aplicação (cluster-wide) antes das migrations, que concedem
 * privilégios a ele. O usuário que executa vira membro do papel para poder `SET ROLE`
 * (testes e ferramentas). Em produção o papel recebe LOGIN e senha pela operação.
 */
export async function ensureDatabaseRoles(client: pg.ClientBase): Promise<void> {
  await client.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_DB_ROLE}') THEN
        CREATE ROLE ${APP_DB_ROLE} NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
      END IF;
    END
    $$;
  `);
  await client.query(`GRANT ${APP_DB_ROLE} TO CURRENT_USER`);
}
