import { loadConfig } from '../config/config.js';
import { runMigrations } from './migrate.js';

const { databaseUrl } = loadConfig(process.env);
await runMigrations(databaseUrl);
process.stdout.write('Migrations aplicadas.\n');
