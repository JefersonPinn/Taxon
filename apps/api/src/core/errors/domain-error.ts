/**
 * Categoria do erro de domínio. O domínio não conhece HTTP: o filtro global traduz a
 * categoria no status (CLAUDE.md §5).
 */
export type DomainErrorKind =
  'INVALID' | 'CONFLICT' | 'NOT_FOUND' | 'FORBIDDEN' | 'UNAUTHENTICATED';

/** Base dos erros de regra de negócio, com `code` estável (ex.: `INVALID_TRANSITION`). */
export abstract class DomainError extends Error {
  protected constructor(
    readonly code: string,
    readonly kind: DomainErrorKind,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}
