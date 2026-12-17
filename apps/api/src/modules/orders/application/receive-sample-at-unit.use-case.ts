import { Inject, Injectable } from '@nestjs/common';
import { SAMPLE_MACHINE, type SampleView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { StateMachineService } from '../../../core/workflow/state-machine.service.js';
import { SAMPLE_REPOSITORY, type SampleRepository } from '../domain/sample-ports.js';
import { sampleScope } from '../domain/sample-scope.js';
import { loadSample, lockSample } from './sample-loader.js';

/** EM_TRANSITO → RECEBIDA na unidade de destino do envio (RN-SMP-06). */
@Injectable()
@Mutation({ entity: 'sample', action: 'RECEIVE_AT_UNIT' })
export class ReceiveSampleAtUnitUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly machine: StateMachineService,
    @Inject(SAMPLE_REPOSITORY) private readonly samples: SampleRepository,
  ) {}

  async execute(id: string): Promise<SampleView> {
    return await this.uow.run(async (tx, actor) => {
      const amostra = await lockSample(this.samples, tx, id);
      const destino = amostra.destinationLabUnitId ?? amostra.currentLabUnitId;
      const { to } = this.machine.transition(SAMPLE_MACHINE, {
        from: amostra.status,
        event: 'RECEIVE_AT_UNIT',
        resource: sampleScope(destino, amostra),
      });
      await this.samples.moveTo(
        tx,
        id,
        actor.tenantId,
        { status: to, currentLabUnitId: destino },
        {
          type: 'RECEBIDA_NA_UNIDADE',
          fromUnitId: amostra.currentLabUnitId,
          toUnitId: destino,
          actorUserId: actor.userId,
          notes: null,
        },
      );
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: { status: amostra.status, labUnitId: amostra.currentLabUnitId },
        newData: { status: to, labUnitId: destino },
      });
      return await loadSample(this.samples, tx, id);
    });
  }
}
