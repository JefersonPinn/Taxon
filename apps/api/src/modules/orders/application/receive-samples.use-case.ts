import { Inject, Injectable } from '@nestjs/common';
import {
  ORDER_ITEM_MACHINE,
  ORDER_MACHINE,
  type ClinicBranchId,
  type ClinicId,
  type LabUnitId,
  type OrderStatus,
  type ReceiveSamplesRequest,
  type ReceiveSamplesResponse,
  type ResourceScope,
  type SampleView,
} from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { TOKEN_GENERATOR, type TokenGenerator } from '../../../core/crypto/token-generator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import {
  InvalidTransitionError,
  StateMachineService,
} from '../../../core/workflow/state-machine.service.js';
import {
  CollectedAtFutureError,
  OrderLabUnitInvalidError,
  OrderNotFoundError,
  SampleItemInvalidError,
  SampleNotFoundError,
  SampleTypeMismatchError,
} from '../domain/errors.js';
import { ORDER_REPOSITORY, type OrderRepository } from '../domain/ports.js';
import { SAMPLE_REPOSITORY, type SampleRepository } from '../domain/sample-ports.js';

/** Pedido que ainda não recebeu amostra: o primeiro tubo o leva para EM_ANALISE. */
const AGUARDANDO_AMOSTRA: readonly OrderStatus[] = ['SOLICITADO', 'AGUARDANDO_COLETA'];

/**
 * Recebimento (PLANEJAMENTO §8.3, D1): cada tubo vira uma amostra com código e QR, atende um ou
 * mais exames do pedido e leva os exames que aguardavam amostra para EM_ANALISE (RN-SMP-04).
 * No balcão, receber de SOLICITADO valida o pedido junto, e isso fica na auditoria.
 */
@Injectable()
@Mutation({ entity: 'exam_order', action: 'RECEIVE_SAMPLES' })
export class ReceiveSamplesUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly machine: StateMachineService,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(SAMPLE_REPOSITORY) private readonly samples: SampleRepository,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(orderId: string, input: ReceiveSamplesRequest): Promise<ReceiveSamplesResponse> {
    return await this.uow.run(async (tx, actor) => {
      const pedido = await this.orders.lock(tx, orderId);
      if (pedido === undefined) {
        throw new OrderNotFoundError();
      }
      if (!(await this.orders.isActiveLabUnit(tx, input.labUnitId))) {
        throw new OrderLabUnitInvalidError();
      }
      const resource: ResourceScope = {
        labUnitIds: [input.labUnitId as LabUnitId],
        clinicId: pedido.clinicId as ClinicId,
        clinicBranchId: pedido.clinicBranchId as ClinicBranchId,
      };
      const primeiro = AGUARDANDO_AMOSTRA.includes(pedido.status);
      if (!primeiro && pedido.status !== 'EM_ANALISE') {
        throw new InvalidTransitionError();
      }
      const novoStatus = primeiro
        ? this.machine.transition(ORDER_MACHINE, {
            from: pedido.status,
            event: 'SAMPLE_RECEIVED',
            resource,
          }).to
        : pedido.status;

      const itens = await this.samples.receivableItems(tx, orderId);
      const iniciados = new Set<string>();
      for (const tubo of input.samples) {
        if (Date.parse(tubo.collectedAt) > this.clock.now().getTime()) {
          throw new CollectedAtFutureError();
        }
        for (const itemId of tubo.orderItemIds) {
          const item = itens.find((i) => i.id === itemId);
          if (item === undefined) {
            throw new SampleItemInvalidError();
          }
          if (item.sampleTypeId !== tubo.sampleTypeId) {
            throw new SampleTypeMismatchError();
          }
          if (item.status === 'EM_ANALISE') {
            continue;
          }
          if (item.status !== 'PENDENTE' && item.status !== 'AGUARDANDO_RECOLETA') {
            throw new SampleItemInvalidError();
          }
          this.machine.transition(ORDER_ITEM_MACHINE, {
            from: item.status,
            event: 'SAMPLE_RECEIVED',
            resource,
          });
          iniciados.add(itemId);
        }
      }

      const ids: string[] = [];
      for (const tubo of input.samples) {
        ids.push(
          await this.samples.create(tx, actor.tenantId, {
            orderId,
            sampleTypeId: tubo.sampleTypeId,
            collectedAt: tubo.collectedAt,
            labUnitId: input.labUnitId,
            receivedBy: actor.userId,
            qrPayload: `TX1.${this.tokens.opaqueBase32()}`,
            orderItemIds: tubo.orderItemIds,
          }),
        );
      }
      await this.samples.startItems(tx, [...iniciados]);
      const implicitValidation = pedido.status === 'SOLICITADO';
      if (primeiro) {
        await this.orders.markReceived(
          tx,
          orderId,
          input.labUnitId,
          implicitValidation ? actor.userId : null,
        );
      }
      await this.audit.record(tx, this, {
        entityId: orderId,
        oldData: { status: pedido.status },
        newData: { status: novoStatus, implicitValidation, sampleIds: ids },
      });

      const order = await this.orders.find(tx, orderId);
      if (order === undefined) {
        throw new OrderNotFoundError();
      }
      const samples: SampleView[] = [];
      for (const id of ids) {
        const amostra = await this.samples.find(tx, id);
        if (amostra === undefined) {
          throw new SampleNotFoundError();
        }
        samples.push(amostra);
      }
      return { order, samples };
    });
  }
}
