import { Inject, Injectable } from '@nestjs/common';
import { SAMPLE_MACHINE, type SampleView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { StateMachineService } from '../../../core/workflow/state-machine.service.js';
import { SAMPLE_REPOSITORY, type SampleRepository } from '../domain/sample-ports.js';
import { sampleScope } from '../domain/sample-scope.js';
import { loadSample, lockSample } from './sample-loader.js';

/** Descarte físico da amostra (§8.3); terminal. */
@Injectable()
@Mutation({ entity: 'sample', action: 'DISCARD' })
export class DiscardSampleUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly machine: StateMachineService,
    @Inject(SAMPLE_REPOSITORY) private readonly samples: SampleRepository,
  ) {}

  async execute(id: string): Promise<SampleView> {
    return await this.uow.run(async (tx, actor) => {
      const amostra = await lockSample(this.samples, tx, id);
      const { to } = this.machine.transition(SAMPLE_MACHINE, {
        from: amostra.status,
        event: 'DISCARD',
        resource: sampleScope(amostra.currentLabUnitId, amostra),
      });
      await this.samples.moveTo(
        tx,
        id,
        actor.tenantId,
        { status: to },
        {
          type: 'DESCARTADA',
          fromUnitId: amostra.currentLabUnitId,
          toUnitId: null,
          actorUserId: actor.userId,
          notes: null,
        },
      );
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: { status: amostra.status },
        newData: { status: to },
      });
      return await loadSample(this.samples, tx, id);
    });
  }
}
