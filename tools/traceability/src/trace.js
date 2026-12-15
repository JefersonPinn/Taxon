/**
 * Rastreabilidade do PLANO_DE_TESTES: §4 (matriz de IDs) × §15 (IDs por fase) × testes.
 * Funções puras sobre texto; a leitura de arquivos fica no cli.js.
 */

const MATRIX_ROW = /^\|\s*(RN-[A-Z]+-\d+)\s*\|/gm;
const COMPLETED = /^\*\*Fases concluídas:\*\*\s*([\d,\s]+)$/m;
const PHASE_ROW = /^\|\s*\*\*(\d+)\s*—[^|]*\*\*\s*\|(.*)$/gm;
const PHASE_REF = /RN-([A-Z]+)-(\*|\d+(?:\.\.\d+)?)((?:\s*,\s*\d+(?:\.\.\d+)?)*)/g;
const TEST_REF = /RN-[A-Z]+-\d+/g;

const pad = (n) => String(n).padStart(2, '0');

export function parseMatrixIds(plano) {
  return new Set([...plano.matchAll(MATRIX_ROW)].map((m) => m[1]));
}

export function parseCompletedPhases(plano) {
  const match = COMPLETED.exec(plano);
  if (!match) {
    throw new Error('PLANO_DE_TESTES §15 sem a linha "**Fases concluídas:** …"');
  }
  return match[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number);
}

function expandNumbers(token) {
  const [inicio, fim = inicio] = token.split('..').map(Number);
  const numeros = [];
  for (let n = inicio; n <= fim; n++) {
    numeros.push(n);
  }
  return numeros;
}

export function parsePhaseIds(plano, matrix) {
  const fases = new Map();
  for (const [, fase, celulas] of plano.matchAll(PHASE_ROW)) {
    const ids = new Set();
    for (const [, prefixo, primeiro, resto] of celulas.matchAll(PHASE_REF)) {
      if (primeiro === '*') {
        for (const id of matrix) {
          if (id.startsWith(`RN-${prefixo}-`)) {
            ids.add(id);
          }
        }
        continue;
      }
      const tokens = [
        primeiro,
        ...resto
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ];
      for (const token of tokens) {
        for (const n of expandNumbers(token)) {
          ids.add(`RN-${prefixo}-${pad(n)}`);
        }
      }
    }
    fases.set(Number(fase), ids);
  }
  return fases;
}

export function checkTraceability(plano, testes) {
  const matrix = parseMatrixIds(plano);
  const fases = parsePhaseIds(plano, matrix);
  const citados = new Set(testes.flatMap((t) => t.match(TEST_REF) ?? []));

  const exigidos = new Set(parseCompletedPhases(plano).flatMap((f) => [...(fases.get(f) ?? [])]));

  return {
    orphans: [...citados].filter((id) => !matrix.has(id)).sort(),
    missing: [...exigidos].filter((id) => !citados.has(id)).sort(),
  };
}
