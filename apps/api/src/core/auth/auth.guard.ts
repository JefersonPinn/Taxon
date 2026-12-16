import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { RequestContext } from '../context/request-context.js';
import { AccessTokenService, isSupportAccess } from './access-token.service.js';
import { PUBLIC_METADATA } from './permission.decorators.js';
import type { AuthenticatedRequest, RequestAuth } from './request-auth.js';
import { SessionGrantsRepository } from './session-grants.repository.js';
import { SupportSessionRepository } from './support-session.repository.js';

const BEARER = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/;

/** 401 para request sem token válido ou com sessão inválida; senão preenche `request.auth`. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: AccessTokenService,
    private readonly sessions: SessionGrantsRepository,
    private readonly supportSessions: SupportSessionRepository,
    private readonly context: RequestContext,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const alvos = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(PUBLIC_METADATA, alvos) === true) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request>();
    const token = BEARER.exec(request.headers.authorization ?? '')?.[1];
    if (token === undefined) {
      throw new UnauthorizedException();
    }
    // verify() só rejeita com InvalidAccessTokenError.
    const subject = await this.tokens.verify(token).catch(() => {
      throw new UnauthorizedException();
    });
    const auth = await this.autenticar(subject);
    if (auth === null) {
      throw new UnauthorizedException();
    }
    (request as AuthenticatedRequest).auth = auth;
    this.context.setActor(auth);
    return true;
  }

  private async autenticar(
    subject: Awaited<ReturnType<AccessTokenService['verify']>>,
  ): Promise<RequestAuth | null> {
    const { userId, tenantId } = subject;
    if (isSupportAccess(subject)) {
      const sessao = await this.supportSessions.load(subject);
      return (
        sessao && {
          userId,
          tenantId,
          membershipId: null,
          ...sessao,
          supportGrantId: subject.supportGrantId,
        }
      );
    }
    const sessao = await this.sessions.load(subject);
    return sessao && { userId, tenantId, membershipId: subject.membershipId, ...sessao };
  }
}
