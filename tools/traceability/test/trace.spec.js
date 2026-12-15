import { describe, expect, it } from 'vitest';
import {
  checkTraceability,
  parseCompletedPhases,
  parseMatrixIds,
  parsePhaseIds,
} from '../src/trace.js';

const PLANO = `
## 4. Matriz

| ID | Regra | Teste | Nível |
|---|---|---|---|
| RN-TEN-01 | a | b | I |
| RN-TEN-02 | a | b | I |
| RN-PRM-03 | a | b | U |
| RN-PRM-04 | a | b | U |
| RN-PRM-05 | a | b | U |
| RN-PRM-06 | a | b | U |
| RN-PRM-08 | a | b | U |
| RN-IDN-01 | a | b | I |
| RN-IDN-02 | a | b | I |

## 15. Ordem TDD por fase do projeto

**Fases concluídas:** 0, 1

| Fase | Primeiros testes (Red) | Depois (Green) |
|---|---|---|
| **0 — Fundação** | Sentinelas | Monorepo |
| **1 — Schema** | guardião (RN-TEN-02), FK (RN-TEN-01) | Schema |
| **2 — Identidade** | \`can()\` (RN-PRM-03..06, 08) → login (RN-IDN-*) | Auth |
`;

describe('[RN-TRACE-01] rastreabilidade matriz → testes', () => {
  it('lê os IDs da matriz', () => {
    expect([...parseMatrixIds(PLANO)].sort()).toEqual([
      'RN-IDN-01',
      'RN-IDN-02',
      'RN-PRM-03',
      'RN-PRM-04',
      'RN-PRM-05',
      'RN-PRM-06',
      'RN-PRM-08',
      'RN-TEN-01',
      'RN-TEN-02',
    ]);
  });

  it('lê as fases concluídas', () => {
    expect(parseCompletedPhases(PLANO)).toEqual([0, 1]);
  });

  it('expande IDs por fase, com intervalos, continuação e curinga', () => {
    const fases = parsePhaseIds(PLANO, parseMatrixIds(PLANO));

    expect([...(fases.get(0) ?? [])]).toEqual([]);
    expect([...(fases.get(1) ?? [])].sort()).toEqual(['RN-TEN-01', 'RN-TEN-02']);
    expect([...(fases.get(2) ?? [])].sort()).toEqual([
      'RN-IDN-01',
      'RN-IDN-02',
      'RN-PRM-03',
      'RN-PRM-04',
      'RN-PRM-05',
      'RN-PRM-06',
      'RN-PRM-08',
    ]);
  });

  it('passa quando toda regra de fase concluída tem teste e nenhum teste cita ID inexistente', () => {
    const testes = ["describe('[RN-TEN-01] x')", "it('[RN-TEN-02] y')"];

    expect(checkTraceability(PLANO, testes)).toEqual({ orphans: [], missing: [] });
  });

  it('aponta regra de fase concluída sem teste', () => {
    expect(checkTraceability(PLANO, ["describe('[RN-TEN-01] x')"]).missing).toEqual(['RN-TEN-02']);
  });

  it('não cobra regra de fase ainda não concluída', () => {
    const testes = ["describe('[RN-TEN-01] [RN-TEN-02] x')"];

    expect(checkTraceability(PLANO, testes).missing).not.toContain('RN-PRM-03');
  });

  it('aponta teste que cita ID fora da matriz', () => {
    const testes = ["describe('[RN-TEN-01] [RN-TEN-02] [RN-XYZ-99] x')"];

    expect(checkTraceability(PLANO, testes).orphans).toEqual(['RN-XYZ-99']);
  });
});
