import type { BranchOption, NamedOption, PricedExamOption, VetOption } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';

export const ORDER_OPTIONS = Symbol('OrderOptionsRepository');

/** Listas mínimas (id e nome) para abrir pedido, só com cadastros ativos. */
export interface OrderOptionsRepository {
  labUnits(tx: Transaction): Promise<readonly NamedOption[]>;
  clinics(tx: Transaction): Promise<readonly NamedOption[]>;
  /** Filiais das clínicas dadas mais as filiais dadas. */
  branches(
    tx: Transaction,
    clinicIds: readonly string[],
    branchIds: readonly string[],
  ): Promise<readonly BranchOption[]>;
  /** Vets aptos a solicitar pela filial (mesma regra de `isEligibleVet`). */
  vets(tx: Transaction, branchId: string): Promise<readonly VetOption[]>;
  /** Exames ativos com preço vigente na tabela da clínica ou na padrão. */
  pricedExams(tx: Transaction, clinicId: string): Promise<readonly PricedExamOption[]>;
}
