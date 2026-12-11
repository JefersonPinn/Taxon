/**
 * Garante exaustividade em `switch` sobre uniões discriminadas.
 * Se um novo membro da união não for tratado, o TypeScript acusa erro de compilação;
 * em tempo de execução, um valor inesperado lança erro explícito.
 */
export function assertNever(value: never): never {
  throw new Error(`Caso não tratado: ${JSON.stringify(value)}`);
}
