import { Inject, Injectable } from '@nestjs/common';
import type { OrderView, SampleView } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { OrderNotFoundError, SampleNotFoundError } from '../domain/errors.js';
import { ORDER_REPOSITORY, type OrderRepository } from '../domain/ports.js';
import {
  LABEL_RENDERER,
  SAMPLE_REPOSITORY,
  type LabelRenderer,
  type SampleRepository,
} from '../domain/sample-ports.js';

/** Leituras do recebimento: guia pelo QR, amostra pelo QR e etiqueta. */
@Injectable()
export class ReadSamplesUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(SAMPLE_REPOSITORY) private readonly samples: SampleRepository,
    @Inject(LABEL_RENDERER) private readonly labels: LabelRenderer,
  ) {}

  async orderByRequisition(token: string): Promise<OrderView> {
    const pedido = await this.uow.run((tx) => this.orders.findByRequisition(tx, token));
    if (pedido === undefined) {
      throw new OrderNotFoundError();
    }
    return pedido;
  }

  async byQr(payload: string): Promise<SampleView> {
    const amostra = await this.uow.run((tx) => this.samples.findByQr(tx, payload));
    if (amostra === undefined) {
      throw new SampleNotFoundError();
    }
    return amostra;
  }

  async label(
    id: string,
    format: 'pdf' | 'zpl',
  ): Promise<{ readonly sampleCode: string; readonly content: Buffer }> {
    const dados = await this.uow.run((tx) => this.samples.label(tx, id));
    if (dados === undefined) {
      throw new SampleNotFoundError();
    }
    const content =
      format === 'pdf' ? await this.labels.pdf(dados) : Buffer.from(this.labels.zpl(dados), 'utf8');
    return { sampleCode: dados.sampleCode, content };
  }
}
