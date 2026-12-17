import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  enterResultsRequestSchema,
  returnItemRequestSchema,
  type EnterResultsRequest,
  type ReturnItemRequest,
  type SubmitResultsResponse,
  type WorksheetView,
} from '@taxon/shared';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { EnterResultsUseCase } from '../application/enter-results.use-case.js';
import { ReadWorksheetUseCase } from '../application/read-worksheet.use-case.js';
import { ReturnItemUseCase } from '../application/return-item.use-case.js';
import { ReviewResultsUseCase } from '../application/review-results.use-case.js';
import { SubmitResultsUseCase } from '../application/submit-results.use-case.js';
import { OrderItemScopeResolver } from './sample-scope.resolvers.js';

const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/** Bancada do exame: digitação, conferência, submissão e devolução (PLANEJAMENTO §8.1). */
@Controller('order-items')
export class OrderItemsController {
  constructor(
    private readonly reading: ReadWorksheetUseCase,
    private readonly entering: EnterResultsUseCase,
    private readonly submitting: SubmitResultsUseCase,
    private readonly reviewing: ReviewResultsUseCase,
    private readonly returning: ReturnItemUseCase,
  ) {}

  @Get(':id/results')
  @RequirePermission('order.read', OrderItemScopeResolver)
  async worksheet(@Param('id', uuid()) id: string): Promise<WorksheetView> {
    return await this.reading.execute(id);
  }

  @Put(':id/results')
  @RequirePermission('result.enter', OrderItemScopeResolver)
  async enter(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(enterResultsRequestSchema)) body: EnterResultsRequest,
  ): Promise<WorksheetView> {
    return await this.entering.execute(id, body);
  }

  @Post(':id/review')
  @HttpCode(200)
  @RequirePermission('result.review', OrderItemScopeResolver)
  async review(@Param('id', uuid()) id: string): Promise<WorksheetView> {
    return await this.reviewing.execute(id);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @RequirePermission('result.submit', OrderItemScopeResolver)
  async submit(@Param('id', uuid()) id: string): Promise<SubmitResultsResponse> {
    return await this.submitting.execute(id);
  }

  @Post(':id/return')
  @HttpCode(200)
  @RequirePermission('report.sign', OrderItemScopeResolver)
  async return(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(returnItemRequestSchema)) body: ReturnItemRequest,
  ): Promise<WorksheetView> {
    return await this.returning.execute(id, body);
  }
}
