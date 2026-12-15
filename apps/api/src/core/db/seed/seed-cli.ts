import pg from 'pg';
import { loadConfig } from '../../config/config.js';
import { seedDemo } from './seed-demo.js';
import { syncPermissions } from './sync-permissions.js';

const { databaseUrl } = loadConfig(process.env);
const pool = new pg.Pool({ connectionString: databaseUrl });
try {
  await syncPermissions(pool);
  await seedDemo(pool);
  process.stdout.write('Seed concluído: catálogo de permissões e tenant demo.\n');
} finally {
  await pool.end();
}
