import { Inject, Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ID_GENERATOR, type IdGenerator } from '../ids/id-generator.js';
import { RequestContext } from './request-context.js';

export const REQUEST_ID_HEADER = 'X-Request-Id';

/** Abre o contexto da requisição; o id é sempre do servidor e volta no cabeçalho. */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(
    private readonly context: RequestContext,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
  ) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const requestId = this.ids.next();
    res.setHeader(REQUEST_ID_HEADER, requestId);
    this.context.run({ requestId, ip: req.ip, userAgent: req.get('user-agent') }, next);
  }
}
