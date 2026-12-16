import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ModuleRef, Reflector } from '@nestjs/core';
import { authorize, type ResourceScope } from '@taxon/shared';
import { RequestContext } from '../context/request-context.js';
import {
  AUTHENTICATED_METADATA,
  PERMISSION_METADATA,
  PUBLIC_METADATA,
  type PermissionRequirement,
} from './permission.decorators.js';
import type { AuthenticatedRequest } from './request-auth.js';

/** Recurso sem resolver é de nível tenant (PLANEJAMENTO §6.2). */
const NIVEL_TENANT: ResourceScope = {};

/**
 * 403 quando falta a permissão exigida no escopo do recurso. Rota sem declaração é negada
 * (fail-closed). A checagem prévia "tem a permissão em algum escopo?" evita consultar o
 * recurso à toa; o resolver lança 404 para recurso que o tenant não enxerga.
 */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly moduleRef: ModuleRef,
    private readonly context: RequestContext,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const alvos = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(PUBLIC_METADATA, alvos) === true) {
      return true;
    }
    const exigida = this.reflector.getAllAndOverride<PermissionRequirement | undefined>(
      PERMISSION_METADATA,
      alvos,
    );
    if (exigida === undefined) {
      // Só sessão (AuthGuard já conferiu); qualquer outra rota sem declaração é negada.
      if (this.reflector.getAllAndOverride<boolean | undefined>(AUTHENTICATED_METADATA, alvos)) {
        return true;
      }
      throw new ForbiddenException();
    }
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const { grants } = request.auth;
    if (!grants.some((g) => g.permissions.includes(exigida.code))) {
      throw new ForbiddenException();
    }
    const recurso =
      exigida.resolver === undefined
        ? NIVEL_TENANT
        : await this.moduleRef.get(exigida.resolver, { strict: false }).resolve(request);
    const decisao = authorize(grants, exigida.code, recurso);
    if (!decisao.allowed) {
      throw new ForbiddenException();
    }
    this.context.setAuthorization({
      permission: exigida.code,
      grantingProfiles: decisao.grantingProfiles,
      scopesUsed: decisao.scopesUsed,
    });
    return true;
  }
}
