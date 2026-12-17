import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  createPriceTableRequestSchema,
  pageQuerySchema,
  priceItemListQuerySchema,
  setPriceRequestSchema,
  updatePriceTableRequestSchema,
  type CreatePriceTableRequest,
  type Page,
  type PageQuery,
  type PriceItemListQuery,
  type PriceItemView,
  type PriceTableView,
  type SetPriceRequest,
  type UpdatePriceTableRequest,
} from '@taxon/shared';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { ClosePriceUseCase } from '../application/close-price.use-case.js';
import { CreatePriceTableUseCase } from '../application/create-price-table.use-case.js';
import { ListPriceTablesUseCase } from '../application/list-price-tables.use-case.js';
import { SetPriceUseCase } from '../application/set-price.use-case.js';
import { UpdatePriceTableUseCase } from '../application/update-price-table.use-case.js';

/** Id malformado responde como inexistente: 404, sem diferenciar. */
const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/**
 * Preços são sigilo comercial: leitura e escrita com `price_table.manage`. Quem abre pedido
 * vê o preço pelo próprio pedido (Fase 4).
 */
@Controller('price-tables')
export class PriceTablesController {
  constructor(
    private readonly listing: ListPriceTablesUseCase,
    private readonly createTable: CreatePriceTableUseCase,
    private readonly updateTable: UpdatePriceTableUseCase,
    private readonly setPrice: SetPriceUseCase,
    private readonly closePrice: ClosePriceUseCase,
  ) {}

  @Get()
  @RequirePermission('price_table.manage')
  async list(
    @Query(new ZodBodyPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<Page<PriceTableView>> {
    return await this.listing.listTables(query);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('price_table.manage')
  async create(
    @Body(new ZodBodyPipe(createPriceTableRequestSchema)) body: CreatePriceTableRequest,
  ): Promise<PriceTableView> {
    return await this.createTable.execute(body);
  }

  @Patch(':id')
  @RequirePermission('price_table.manage')
  async update(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(updatePriceTableRequestSchema)) body: UpdatePriceTableRequest,
  ): Promise<PriceTableView> {
    return await this.updateTable.execute(id, body);
  }

  @Get(':id/items')
  @RequirePermission('price_table.manage')
  async items(
    @Param('id', uuid()) id: string,
    @Query(new ZodBodyPipe(priceItemListQuerySchema)) query: PriceItemListQuery,
  ): Promise<Page<PriceItemView>> {
    return await this.listing.listItems(id, query);
  }

  @Post(':id/items')
  @HttpCode(201)
  @RequirePermission('price_table.manage')
  async set(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(setPriceRequestSchema)) body: SetPriceRequest,
  ): Promise<PriceItemView> {
    return await this.setPrice.execute(id, body);
  }

  @Post(':id/items/:itemId/close')
  @HttpCode(200)
  @RequirePermission('price_table.manage')
  async close(
    @Param('id', uuid()) id: string,
    @Param('itemId', uuid()) itemId: string,
  ): Promise<PriceItemView> {
    return await this.closePrice.execute(id, itemId);
  }
}
