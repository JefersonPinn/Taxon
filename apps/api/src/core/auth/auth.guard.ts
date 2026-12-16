import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { RequestContext } from '../context/request-context.js';
import { AccessTokenService } from './access-token.service.js';
import { PUBLIC_METADATA } from './permission.decorators.js';
import type { AuthenticatedRequest } from './request-auth.js';
import { SessionGrantsRepository } from './session-grants.repository.js';

const BEARER = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/;

/** 401 para request sem token válido ou com sessão inválida; senão preenche `request.auth`. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: AccessTokenService,
    private readonly sessions: SessionGrantsRepository,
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
    const sessao = await this.sessions.load(subject);
    if (sessao === null) {
      throw new UnauthorizedException();
    }
    (request as AuthenticatedRequest).auth = { ...subject, ...sessao };
    this.context.setActor(subject);
    return true;
  }
}
