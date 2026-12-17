import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  StreamableFile,
} from '@nestjs/common';
import {
  receiveSamplesRequestSchema,
  rejectSampleRequestSchema,
  transferSampleRequestSchema,
  type OrderView,
  type ReceiveSamplesRequest,
  type ReceiveSamplesResponse,
  type RejectSampleRequest,
  type SampleView,
  type TransferSampleRequest,
} from '@taxon/shared';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { DiscardSampleUseCase } from '../application/discard-sample.use-case.js';
import { ReadSamplesUseCase } from '../application/read-samples.use-case.js';
import { ReceiveSampleAtUnitUseCase } from '../application/receive-sample-at-unit.use-case.js';
import { ReceiveSamplesUseCase } from '../application/receive-samples.use-case.js';
import { RejectSampleUseCase } from '../application/reject-sample.use-case.js';
import { TransferSampleUseCase } from '../application/transfer-sample.use-case.js';
import {
  ReceiveSamplesScopeResolver,
  RequisitionScopeResolver,
  SampleDestinationScopeResolver,
  SampleQrScopeResolver,
  SampleScopeResolver,
} from './sample-scope.resolvers.js';

const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/** Recebimento, etiqueta e custódia de amostras (PLANEJAMENTO §8.3). */
@Controller()
export class SamplesController {
  constructor(
    private readonly reading: ReadSamplesUseCase,
    private readonly receive: ReceiveSamplesUseCase,
    private readonly transferSample: TransferSampleUseCase,
    private readonly receiveAtUnit: ReceiveSampleAtUnitUseCase,
    private readonly rejectSample: RejectSampleUseCase,
    private readonly discardSample: DiscardSampleUseCase,
  ) {}

  @Get('requisitions/:token')
  @RequirePermission('order.read', RequisitionScopeResolver)
  async requisition(@Param('token') token: string): Promise<OrderView> {
    return await this.reading.orderByRequisition(token);
  }

  @Post('orders/:id/samples')
  @HttpCode(201)
  @RequirePermission('sample.receive', ReceiveSamplesScopeResolver)
  async receiveSamples(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(receiveSamplesRequestSchema)) body: ReceiveSamplesRequest,
  ): Promise<ReceiveSamplesResponse> {
    return await this.receive.execute(id, body);
  }

  @Get('samples/by-qr/:payload')
  @RequirePermission('order.read', SampleQrScopeResolver)
  async byQr(@Param('payload') payload: string): Promise<SampleView> {
    return await this.reading.byQr(payload);
  }

  @Get('samples/:id/label.pdf')
  @RequirePermission('sample.receive', SampleScopeResolver)
  async labelPdf(@Param('id', uuid()) id: string): Promise<StreamableFile> {
    const { sampleCode, content } = await this.reading.label(id, 'pdf');
    return new StreamableFile(content, {
      type: 'application/pdf',
      disposition: `inline; filename="etiqueta-${sampleCode}.pdf"`,
    });
  }

  @Get('samples/:id/label.zpl')
  @RequirePermission('sample.receive', SampleScopeResolver)
  async labelZpl(@Param('id', uuid()) id: string): Promise<StreamableFile> {
    const { sampleCode, content } = await this.reading.label(id, 'zpl');
    return new StreamableFile(content, {
      type: 'text/plain; charset=utf-8',
      disposition: `inline; filename="etiqueta-${sampleCode}.zpl"`,
    });
  }

  @Post('samples/:id/transfer')
  @HttpCode(200)
  @RequirePermission('sample.transfer', SampleScopeResolver)
  async transfer(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(transferSampleRequestSchema)) body: TransferSampleRequest,
  ): Promise<SampleView> {
    return await this.transferSample.execute(id, body);
  }

  @Post('samples/:id/receive-at-unit')
  @HttpCode(200)
  @RequirePermission('sample.transfer', SampleDestinationScopeResolver)
  async receiveAtUnitRoute(@Param('id', uuid()) id: string): Promise<SampleView> {
    return await this.receiveAtUnit.execute(id);
  }

  @Post('samples/:id/reject')
  @HttpCode(200)
  @RequirePermission('sample.reject', SampleScopeResolver)
  async reject(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(rejectSampleRequestSchema)) body: RejectSampleRequest,
  ): Promise<SampleView> {
    return await this.rejectSample.execute(id, body);
  }

  @Post('samples/:id/discard')
  @HttpCode(200)
  @RequirePermission('sample.transfer', SampleScopeResolver)
  async discard(@Param('id', uuid()) id: string): Promise<SampleView> {
    return await this.discardSample.execute(id);
  }
}
