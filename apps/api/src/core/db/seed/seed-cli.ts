import pg from 'pg';
import { loadConfig } from '../../config/config.js';
import { syncPermissions } from './sync-permissions.js';

const { databaseUrl } = loadConfig(process.env);
const pool = new pg.Pool({ connectionString: databaseUrl });
try {
  await syncPermissions(pool);
  process.stdout.write('Seed concluído: catálogo de permissões sincronizado.\n');
} finally {
  await pool.end();
}
