import { SetMetadata } from '@nestjs/common';

export const MUTATION_METADATA = 'taxon:mutation';

export interface MutationSpec {
  /** Nome da entidade na trilha (`entity_name`). */
  readonly entity: string;
  /** Ação registrada (`action`), ex.: `CREATE`, `UPDATE`, `CANCEL`. */
  readonly action: string;
}

/**
 * Marca o caso de uso como mutação de domínio: ele grava exatamente uma linha de auditoria
 * na própria transação (CLAUDE.md §6.3), cobrado pelo teste de introspecção (RN-AUD-02).
 */
export const Mutation = (spec: MutationSpec): ClassDecorator =>
  SetMetadata(MUTATION_METADATA, spec);
