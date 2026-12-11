import { expect } from 'vitest';

interface ErroEsperado {
  /** SQLSTATE, ex.: 23503 (FK), 23505 (unique), 23514 (check), 23P01 (exclusion), 42501 (privilégio/RLS), P0001 (trigger). */
  readonly code: string;
  readonly constraint?: string;
  readonly message?: RegExp;
}

/** Verifica a falha do banco pelo SQLSTATE e pela constraint — nunca só pela mensagem. */
export async function expectDbError(
  promise: Promise<unknown>,
  esperado: ErroEsperado,
): Promise<void> {
  let erro: unknown;
  try {
    await promise;
  } catch (e) {
    erro = e;
  }
  expect(erro, 'a operação deveria ter falhado no banco').toBeDefined();
  const { code, constraint, message } = erro as {
    code?: string;
    constraint?: string;
    message?: string;
  };
  expect({ code, message }).toMatchObject({ code: esperado.code });
  if (esperado.constraint !== undefined) {
    expect(constraint).toBe(esperado.constraint);
  }
  if (esperado.message !== undefined) {
    expect(message).toMatch(esperado.message);
  }
}
