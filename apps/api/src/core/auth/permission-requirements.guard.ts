import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { findPermission } from '@taxon/shared';
import { MfaRequiredError, StepUpRequiredError } from './errors.js';
import { PERMISSION_METADATA, type PermissionRequirement } from './permission.decorators.js';
import type { AuthenticatedRequest } from './request-auth.js';
import { StepUpTokenService } from './step-up-token.service.js';

export const STEP_UP_HEADER = 'x-step-up-token';

/**
 * Requisitos extras da permissão (PLANEJAMENTO §6.2), checados depois do PermissionGuard:
 * só quem já tem a permissão descobre que falta o requisito.
 */
@Injectable()
export class PermissionRequirementsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly stepUps: StepUpTokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const exigida = this.reflector.getAllAndOverride<PermissionRequirement | undefined>(
      PERMISSION_METADATA,
      [context.getHandler(), context.getClass()],
    );
    if (exigida === undefined) {
      return true;
    }
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const permissao = findPermission(exigida.code);
    if (permissao.requiresMfa && !request.auth.mfaEnabled) {
      throw new MfaRequiredError();
    }
    if (permissao.requiresStepUp) {
      const token = request.get(STEP_UP_HEADER);
      const { userId, membershipId } = request.auth;
      if (
        token === undefined ||
        membershipId === null ||
        !(await this.stepUps.isValidFor(token, { userId, membershipId }))
      ) {
        throw new StepUpRequiredError();
      }
    }
    return true;
  }
}
