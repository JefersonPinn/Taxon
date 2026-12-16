import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { UnitOfWork } from '../db/unit-of-work.js';
import type { AuthenticatedRequest } from './request-auth.js';

/**
 * Último guard: toda requisição autorizada do suporte da plataforma vira linha de auditoria
 * antes de chegar ao handler (RN-IDN-06). Se a gravação falhar, a requisição não segue.
 */
@Injectable()
export class SupportAuditGuard implements CanActivate {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { auth } = context.switchToHttp().getRequest<Partial<AuthenticatedRequest>>();
    if (auth?.supportGrantId !== undefined) {
      await this.uow.run((tx) => this.audit.recordSupportEvent(tx, 'SUPPORT_REQUEST'));
    }
    return true;
  }
}
