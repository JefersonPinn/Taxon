import { Inject, Injectable } from '@nestjs/common';
import type { SupportGrantRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { NotAPlatformAdminError } from '../domain/errors.js';
import { SUPPORT_GRANTS, type SupportGrantStore } from './support-grants.port.js';

/** O gerente concede acesso temporário de leitura ao suporte da plataforma (RN-IDN-06). */
@Injectable()
@Mutation({ entity: 'support_access_grant', action: 'CREATE' })
export class CreateSupportGrantUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(SUPPORT_GRANTS) private readonly grants: SupportGrantStore,
  ) {}

  async execute(input: SupportGrantRequest): Promise<{ id: string }> {
    return await this.uow.run(async (tx, actor) => {
      if (!(await this.grants.isPlatformAdmin(tx, input.platformAdminUserId))) {
        throw new NotAPlatformAdminError();
      }
      const id = await this.grants.create(tx, {
        tenantId: actor.tenantId,
        grantedBy: actor.userId,
        platformAdminUserId: input.platformAdminUserId,
        reason: input.reason,
        hours: input.hours,
      });
      await this.audit.record(tx, this, {
        entityId: id,
        newData: { platformAdminUserId: input.platformAdminUserId, hours: input.hours },
        reason: input.reason,
      });
      return { id };
    });
  }
}
