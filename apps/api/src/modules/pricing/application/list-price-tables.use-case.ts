import { Inject, Injectable } from '@nestjs/common';
import type {
  Page,
  PageQuery,
  PriceItemListQuery,
  PriceItemView,
  PriceTableView,
} from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { PriceTableNotFoundError } from '../domain/errors.js';
import { PRICE_TABLE_REPOSITORY, type PriceTableRepository } from '../domain/ports.js';

@Injectable()
export class ListPriceTablesUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(PRICE_TABLE_REPOSITORY) private readonly tables: PriceTableRepository,
  ) {}

  async listTables(page: PageQuery): Promise<Page<PriceTableView>> {
    return await this.uow.run((tx) => this.tables.list(tx, page));
  }

  async listItems(priceTableId: string, query: PriceItemListQuery): Promise<Page<PriceItemView>> {
    return await this.uow.run(async (tx) => {
      if (!(await this.tables.exists(tx, priceTableId))) {
        throw new PriceTableNotFoundError();
      }
      return await this.tables.listItems(tx, priceTableId, query);
    });
  }
}
