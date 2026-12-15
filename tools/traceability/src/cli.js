import { glob, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { checkTraceability } from './trace.js';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const TESTES =
  '{apps,packages,tools}/**/*.{spec,int-spec,contract-spec,prop-spec,e2e,visual}.{ts,tsx,js}';
// O spec do próprio trace cita IDs fictícios de propósito.
const IGNORAR = (f) => f.includes('node_modules') || f.startsWith('tools/traceability/');

const plano = await readFile(`${repoRoot}PLANO_DE_TESTES.md`, 'utf8');
const arquivos = [];
for await (const f of glob(TESTES, { cwd: repoRoot })) {
  if (!IGNORAR(f)) {
    arquivos.push(f);
  }
}
const testes = await Promise.all(arquivos.map((f) => readFile(`${repoRoot}${f}`, 'utf8')));
const { orphans, missing } = checkTraceability(plano, testes);

if (orphans.length > 0) {
  process.stderr.write(
    `IDs citados em testes que não existem na matriz (§4): ${orphans.join(', ')}\n`,
  );
}
if (missing.length > 0) {
  process.stderr.write(`Regras de fases concluídas sem teste (§15): ${missing.join(', ')}\n`);
}
if (orphans.length > 0 || missing.length > 0) {
  process.exit(1);
}
process.stdout.write(`Rastreabilidade ok: ${arquivos.length} arquivos de teste verificados.\n`);
