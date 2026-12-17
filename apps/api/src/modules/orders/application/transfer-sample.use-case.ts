import { Inject, Injectable } from '@nestjs/common';
import { SAMPLE_MACHINE, type SampleView, type TransferSampleRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { StateMachineService } from '../../../core/workflow/state-machine.service.js';
import { OrderLabUnitInvalidError, SampleTransferSameUnitError } from '../domain/errors.js';
import { ORDER_REPOSITORY, type OrderRepository } from '../domain/ports.js';
import { SAMPLE_REPOSITORY, type SampleRepository } from '../domain/sample-ports.js';
import { sampleScope } from '../domain/sample-scope.js';
import { loadSample, lockSample } from './sample-loader.js';

/** RECEBIDA → EM_TRANSITO (RN-SMP-06): a custódia registra origem e destino. */
@Injectable()
@Mutation({ entity: 'sample', action: 'TRANSFER' })
export class TransferSampleUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly machine: StateMachineService,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(SAMPLE_REPOSITORY) private readonly samples: SampleRepository,
  ) {}

  async execute(id: string, input: TransferSampleRequest): Promise<SampleView> {
    return await this.uow.run(async (tx, actor) => {
      const amostra = await lockSample(this.samples, tx, id);
      const { to } = this.machine.transition(SAMPLE_MACHINE, {
        from: amostra.status,
        event: 'TRANSFER',
        resource: sampleScope(amostra.currentLabUnitId, amostra),
      });
      if (input.toLabUnitId === amostra.currentLabUnitId) {
        throw new SampleTransferSameUnitError();
      }
      if (!(await this.orders.isActiveLabUnit(tx, input.toLabUnitId))) {
        throw new OrderLabUnitInvalidError();
      }
      await this.samples.moveTo(
        tx,
        id,
        actor.tenantId,
        { status: to },
        {
          type: 'ENVIADA',
          fromUnitId: amostra.currentLabUnitId,
          toUnitId: input.toLabUnitId,
          actorUserId: actor.userId,
          notes: input.notes ?? null,
        },
      );
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: { status: amostra.status, labUnitId: amostra.currentLabUnitId },
        newData: { status: to, toLabUnitId: input.toLabUnitId },
      });
      return await loadSample(this.samples, tx, id);
    });
  }
}
