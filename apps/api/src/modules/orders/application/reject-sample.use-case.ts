import { Inject, Injectable } from '@nestjs/common';
import {
  ORDER_ITEM_MACHINE,
  SAMPLE_MACHINE,
  type RejectSampleRequest,
  type SampleView,
} from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { Outbox } from '../../../core/outbox/outbox.js';
import { StateMachineService } from '../../../core/workflow/state-machine.service.js';
import { OrderNotFoundError } from '../domain/errors.js';
import { ORDER_REPOSITORY, type OrderRepository } from '../domain/ports.js';
import { SAMPLE_REPOSITORY, type SampleRepository } from '../domain/sample-ports.js';
import { sampleScope } from '../domain/sample-scope.js';
import { loadSample, lockSample } from './sample-loader.js';

/**
 * Rejeição com motivo padronizado (RN-SMP-05): os exames da amostra que ficam sem outra amostra
 * válida vão para AGUARDANDO_RECOLETA e a clínica é avisada pelo outbox.
 */
@Injectable()
@Mutation({ entity: 'sample', action: 'REJECT' })
export class RejectSampleUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly outbox: Outbox,
    private readonly machine: StateMachineService,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(SAMPLE_REPOSITORY) private readonly samples: SampleRepository,
  ) {}

  async execute(id: string, input: RejectSampleRequest): Promise<SampleView> {
    return await this.uow.run(async (tx, actor) => {
      const amostra = await lockSample(this.samples, tx, id);
      if ((await this.orders.lock(tx, amostra.orderId)) === undefined) {
        throw new OrderNotFoundError();
      }
      const resource = sampleScope(amostra.currentLabUnitId, amostra);
      const { to } = this.machine.transition(SAMPLE_MACHINE, {
        from: amostra.status,
        event: 'REJECT',
        resource,
        reason: input.reasonCode,
      });
      const semAmostra = await this.samples.itemsLeftWithoutSample(tx, id);
      if (semAmostra.length > 0) {
        this.machine.transition(ORDER_ITEM_MACHINE, {
          from: 'EM_ANALISE',
          event: 'SAMPLE_REJECTED',
          resource,
        });
      }
      const notes = input.notes ?? null;
      await this.samples.reject(
        tx,
        id,
        actor.tenantId,
        { code: input.reasonCode, notes },
        {
          type: 'REJEITADA',
          fromUnitId: amostra.currentLabUnitId,
          toUnitId: null,
          actorUserId: actor.userId,
          notes,
        },
      );
      await this.samples.setItemsStatus(tx, semAmostra, 'AGUARDANDO_RECOLETA');
      await this.outbox.publish(tx, actor.tenantId, {
        type: 'SampleRejected',
        aggregate: 'sample',
        aggregateId: id,
        payload: { sampleId: id, orderId: amostra.orderId, clinicBranchId: amostra.clinicBranchId },
      });
      await this.audit.record(tx, this, {
        entityId: id,
        reason: notes === null ? input.reasonCode : `${input.reasonCode}: ${notes}`,
        oldData: { status: amostra.status },
        newData: { status: to, reasonCode: input.reasonCode, recollectItemIds: semAmostra },
      });
      return await loadSample(this.samples, tx, id);
    });
  }
}
