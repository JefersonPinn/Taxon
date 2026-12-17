import { Module } from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module.js';
import { ClosePriceUseCase } from './application/close-price.use-case.js';
import { CreatePriceTableUseCase } from './application/create-price-table.use-case.js';
import { ListPriceTablesUseCase } from './application/list-price-tables.use-case.js';
import { SetPriceUseCase } from './application/set-price.use-case.js';
import { UpdatePriceTableUseCase } from './application/update-price-table.use-case.js';
import { PRICE_TABLE_REPOSITORY } from './domain/ports.js';
import { PgPriceTableRepository } from './infrastructure/pg-price-table.repository.js';
import { PriceTablesController } from './interface/price-tables.controller.js';

/** Tabelas de preço com vigência (PLANEJAMENTO §2 e §15). */
@Module({
  imports: [AuthModule],
  controllers: [PriceTablesController],
  providers: [
    { provide: PRICE_TABLE_REPOSITORY, useClass: PgPriceTableRepository },
    ListPriceTablesUseCase,
    CreatePriceTableUseCase,
    UpdatePriceTableUseCase,
    SetPriceUseCase,
    ClosePriceUseCase,
  ],
})
export class PricingModule {}
