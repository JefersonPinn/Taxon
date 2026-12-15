import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import { DomainError, type DomainErrorKind } from './domain-error.js';

const STATUS_POR_CATEGORIA: Readonly<Record<DomainErrorKind, number>> = {
  INVALID: HttpStatus.UNPROCESSABLE_ENTITY,
  CONFLICT: HttpStatus.CONFLICT,
  NOT_FOUND: HttpStatus.NOT_FOUND,
  FORBIDDEN: HttpStatus.FORBIDDEN,
  UNAUTHENTICATED: HttpStatus.UNAUTHORIZED,
};

const CODIGO_POR_STATUS: Readonly<Record<number, { code: string; title: string }>> = {
  400: { code: 'BAD_REQUEST', title: 'Requisição inválida.' },
  401: { code: 'UNAUTHENTICATED', title: 'Autenticação necessária.' },
  403: { code: 'FORBIDDEN', title: 'Acesso negado.' },
  404: { code: 'NOT_FOUND', title: 'Recurso não encontrado.' },
  409: { code: 'CONFLICT', title: 'Conflito com o estado atual.' },
  422: { code: 'UNPROCESSABLE', title: 'Requisição não processável.' },
};

const INTERNO = { code: 'INTERNAL_ERROR', title: 'Erro interno.' };

interface Problem {
  readonly type: 'about:blank';
  readonly title: string;
  readonly status: number;
  readonly code: string;
}

/**
 * Traduz qualquer erro em `application/problem+json` (RFC 9457) com `code` estável.
 * Erros inesperados viram 500 genérico: a mensagem interna nunca chega ao cliente
 * (pode conter dado pessoal — CLAUDE.md §6.6); o log registra só o tipo do erro.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const problem = this.toProblem(exception);
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(problem.status)
      .type('application/problem+json')
      .send(JSON.stringify(problem));
  }

  private toProblem(exception: unknown): Problem {
    if (exception instanceof DomainError) {
      const status = STATUS_POR_CATEGORIA[exception.kind];
      return { type: 'about:blank', title: exception.message, status, code: exception.code };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const { code, title } = CODIGO_POR_STATUS[status] ?? INTERNO;
      return { type: 'about:blank', title, status, code };
    }
    const tipo = exception instanceof Error ? exception.name : typeof exception;
    this.logger.error(`erro inesperado: ${tipo}`);
    return { type: 'about:blank', ...INTERNO, status: HttpStatus.INTERNAL_SERVER_ERROR };
  }
}
