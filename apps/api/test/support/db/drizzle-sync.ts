import { execFile } from 'node:child_process';
import { cp, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const API_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const MIGRATIONS = join(API_ROOT, 'drizzle');
const DRIZZLE_KIT = join(API_ROOT, 'node_modules', '.bin', 'drizzle-kit');

export interface PendingMigration {
  readonly file: string;
  readonly sql: string;
}

/**
 * Roda `drizzle-kit check` e `generate` contra uma cópia das migrations comitadas e devolve
 * o que seria gerado: vazio significa schema e migrations sincronizados (PLANO_DE_TESTES §5).
 * Roda fora de `apps/api` para não herdar o drizzle.config.ts.
 */
export async function pendingMigrations(schemaPath: string): Promise<PendingMigration[]> {
  const dir = await mkdtemp(join(tmpdir(), 'taxon-drizzle-'));
  const out = join(dir, 'drizzle');
  try {
    await cp(MIGRATIONS, out, { recursive: true });
    const antes = new Set(await sqlFiles(out));

    // O drizzle-kit prefixa './' no --out: o caminho precisa ser relativo ao cwd.
    await run(DRIZZLE_KIT, ['check', '--dialect', 'postgresql', '--out', 'drizzle'], { cwd: dir });
    await run(
      DRIZZLE_KIT,
      [
        'generate',
        '--dialect',
        'postgresql',
        '--casing',
        'snake_case',
        '--schema',
        schemaPath,
        '--out',
        'drizzle',
      ],
      { cwd: dir },
    );

    const novos = (await sqlFiles(out)).filter((f) => !antes.has(f));
    return await Promise.all(
      novos.map(async (file) => ({ file, sql: await readFile(join(out, file), 'utf8') })),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function sqlFiles(dir: string): Promise<string[]> {
  return (await readdir(dir)).filter((f) => f.endsWith('.sql'));
}
