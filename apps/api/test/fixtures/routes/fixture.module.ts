import { Controller, Get, Module, Post } from '@nestjs/common';
import {
  Authenticated,
  Public,
  RequirePermission,
} from '../../../src/core/auth/permission.decorators.js';

/** Controllers de exemplo para provar que o guardião de rotas detecta violações. */

@Controller('fixture')
class RotasFixtureController {
  @Get('com-permissao')
  @RequirePermission('order.read')
  comPermissao(): string {
    return 'ok';
  }

  @Get('publica')
  @Public()
  publica(): string {
    return 'ok';
  }

  @Post('sem-declaracao')
  semDeclaracao(): string {
    return 'ok';
  }

  @Get('ambigua')
  @Public()
  @RequirePermission('order.read')
  ambigua(): string {
    return 'ok';
  }

  @Get('autenticada')
  @Authenticated()
  autenticada(): string {
    return 'ok';
  }

  @Get('autenticada-e-publica')
  @Authenticated()
  @Public()
  autenticadaEPublica(): string {
    return 'ok';
  }

  @Get('autenticada-e-com-permissao')
  @Authenticated()
  @RequirePermission('order.read')
  autenticadaEComPermissao(): string {
    return 'ok';
  }
}

@Controller('fixture-publico')
@Public()
class ControllerPublicoFixture {
  @Get()
  herdaDaClasse(): string {
    return 'ok';
  }
}

@Module({ controllers: [RotasFixtureController, ControllerPublicoFixture] })
export class RoutesFixtureModule {}
