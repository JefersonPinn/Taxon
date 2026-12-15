import type { Server } from 'node:http';
import {
  Controller,
  ForbiddenException,
  Get,
  Module,
  NotFoundException,
  UnauthorizedException,
  type INestApplication,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DomainError, type DomainErrorKind } from './domain-error.js';
import { ProblemDetailsFilter } from './problem-details.filter.js';

class ErroDeExemplo extends DomainError {
  constructor(kind: DomainErrorKind) {
    super('EXEMPLO', kind, 'Mensagem para o usuário.');
  }
}

@Controller('erros')
class ErrosController {
  @Get('invalido')
  invalido(): never {
    throw new ErroDeExemplo('INVALID');
  }

  @Get('conflito')
  conflito(): never {
    throw new ErroDeExemplo('CONFLICT');
  }

  @Get('nao-encontrado')
  naoEncontrado(): never {
    throw new ErroDeExemplo('NOT_FOUND');
  }

  @Get('proibido')
  proibido(): never {
    throw new ErroDeExemplo('FORBIDDEN');
  }

  @Get('nao-autenticado')
  naoAutenticado(): never {
    throw new ErroDeExemplo('UNAUTHENTICATED');
  }

  @Get('http-401')
  http401(): never {
    throw new UnauthorizedException();
  }

  @Get('http-403')
  http403(): never {
    throw new ForbiddenException();
  }

  @Get('http-404')
  http404(): never {
    throw new NotFoundException();
  }

  @Get('inesperado')
  inesperado(): never {
    throw new Error('detalhe interno com dado sensível: tutor@exemplo.com');
  }
}

@Module({
  controllers: [ErrosController],
  providers: [{ provide: APP_FILTER, useClass: ProblemDetailsFilter }],
})
class ErrosModule {}

describe('ProblemDetailsFilter — erros em application/problem+json (CLAUDE.md §5)', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    const ref = await Test.createTestingModule({ imports: [ErrosModule] }).compile();
    app = ref.createNestApplication<INestApplication<Server>>();
    app.useLogger(false);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const get = (path: string) => request(app.getHttpServer()).get(`/erros/${path}`);

  it.each([
    ['invalido', 422],
    ['conflito', 409],
    ['nao-encontrado', 404],
    ['proibido', 403],
    ['nao-autenticado', 401],
  ])('erro de domínio %s vira HTTP %i com o código estável', async (rota, status) => {
    const resposta = await get(rota);

    expect(resposta.status).toBe(status);
    expect(resposta.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(resposta.body).toEqual({
      type: 'about:blank',
      title: 'Mensagem para o usuário.',
      status,
      code: 'EXEMPLO',
    });
  });

  it.each([
    ['http-401', 401, 'UNAUTHENTICATED'],
    ['http-403', 403, 'FORBIDDEN'],
    ['http-404', 404, 'NOT_FOUND'],
  ])('exceção HTTP do Nest (%s) também sai como problem+json', async (rota, status, code) => {
    const resposta = await get(rota);

    expect(resposta.status).toBe(status);
    expect(resposta.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(resposta.body).toMatchObject({ status, code });
  });

  it('erro inesperado vira 500 genérico, sem vazar a mensagem interna', async () => {
    const resposta = await get('inesperado');

    expect(resposta.status).toBe(500);
    expect(resposta.body).toEqual({
      type: 'about:blank',
      title: 'Erro interno.',
      status: 500,
      code: 'INTERNAL_ERROR',
    });
    expect(JSON.stringify(resposta.body)).not.toContain('tutor@exemplo.com');
  });
});
