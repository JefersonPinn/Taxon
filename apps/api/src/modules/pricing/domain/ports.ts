import type {
  Page,
  PageQuery,
  PriceItemListQuery,
  PriceItemView,
  PriceTableView,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';

export const PRICE_TABLE_REPOSITORY = Symbol('PRICE_TABLE_REPOSITORY');

/** Tabelas de preço e seus itens, no tenant da transação (RLS). Vigências vêm do banco. */
export interface PriceTableRepository {
  create(tx: Transaction, tenantId: string, name: string): Promise<PriceTableView>;
  /** Trava a linha (`FOR UPDATE`); `undefined` se não existir no tenant. */
  findForUpdate(tx: Transaction, id: string): Promise<PriceTableView | undefined>;
  exists(tx: Transaction, id: string): Promise<boolean>;
  rename(tx: Transaction, id: string, name: string): Promise<PriceTableView>;
  /** Marca a tabela como padrão e desmarca a anterior; devolve o id da anterior, se havia. */
  makeDefault(tx: Transaction, id: string): Promise<string | null>;
  unsetDefault(tx: Transaction, id: string): Promise<void>;
  list(tx: Transaction, page: PageQuery): Promise<Page<PriceTableView>>;

  examExists(tx: Transaction, examId: string): Promise<boolean>;
  /** Encerra o preço vigente do exame na tabela, se houver; devolve o encerrado. */
  closeCurrent(
    tx: Transaction,
    priceTableId: string,
    examId: string,
  ): Promise<PriceItemView | undefined>;
  createItem(
    tx: Transaction,
    tenantId: string,
    data: { readonly priceTableId: string; readonly examId: string; readonly price: string },
  ): Promise<PriceItemView>;
  findItemForUpdate(
    tx: Transaction,
    priceTableId: string,
    id: string,
  ): Promise<PriceItemView | undefined>;
  closeItem(tx: Transaction, id: string): Promise<PriceItemView>;
  listItems(
    tx: Transaction,
    priceTableId: string,
    query: PriceItemListQuery,
  ): Promise<Page<PriceItemView>>;
}
