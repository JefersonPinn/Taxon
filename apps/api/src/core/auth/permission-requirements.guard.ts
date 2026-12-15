import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { findPermission } from '@taxon/shared';
import { MfaRequiredError } from './errors.js';
import { PERMISSION_METADATA, type PermissionRequirement } from './permission.decorators.js';
import type { AuthenticatedRequest } from './request-auth.js';

/**
 * Requisitos extras da permissão (PLANEJAMENTO §6.2), checados depois do PermissionGuard:
 * só quem já tem a permissão descobre que falta o requisito.
 */
@Injectable()
export class PermissionRequirementsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const exigida = this.reflector.getAllAndOverride<PermissionRequirement | undefined>(
      PERMISSION_METADATA,
      [context.getHandler(), context.getClass()],
    );
    if (exigida === undefined) {
      return true;
    }
    const { auth } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (findPermission(exigida.code).requiresMfa && !auth.mfaEnabled) {
      throw new MfaRequiredError();
    }
    return true;
  }
}
