import { Controller, Get, Injectable, Module, NotFoundException, Param } from '@nestjs/common';
import type { LabUnitId, ResourceScope } from '@taxon/shared';
import { z } from 'zod';
import {
  Authenticated,
  Public,
  RequirePermission,
  type ResourceResolver,
} from '../../../src/core/auth/permission.decorators.js';
import type { AuthenticatedRequest } from '../../../src/core/auth/request-auth.js';
import { TenantDatabase } from '../../../src/core/db/tenant-database.js';

/** Resolver de exemplo: a unidade só existe se o tenant do token a enxerga (RLS). */
@Injectable()
class UnidadeResolver implements ResourceResolver {
  constructor(private readonly db: TenantDatabase) {}

  async resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
    const id = z.uuid().safeParse(request.params.id);
    if (!id.success) {
      throw new NotFoundException();
    }
    const { rows } = await this.db.run(request.auth.tenantId, (c) =>
      c.query<{ id: string }>('SELECT id FROM lab_units WHERE id = $1', [id.data]),
    );
    const unidade = rows[0];
    if (unidade === undefined) {
      throw new NotFoundException();
    }
    return { labUnitIds: [unidade.id as LabUnitId] };
  }
}

@Controller('fx')
class AuthFixtureController {
  @Get('publica')
  @Public()
  publica(): string {
    return 'ok';
  }

  @Get('autenticada')
  @Authenticated()
  autenticada(): string {
    return 'ok';
  }

  @Get('catalogo')
  @RequirePermission('catalog.manage')
  catalogo(): string {
    return 'ok';
  }

  @Get('faturamento')
  @RequirePermission('billing.manage')
  faturamento(): string {
    return 'ok';
  }

  @Get('assinatura')
  @RequirePermission('report.sign')
  assinatura(): string {
    return 'ok';
  }

  @Get('unidades/:id')
  @RequirePermission('order.read', UnidadeResolver)
  unidade(@Param('id') id: string): string {
    return id;
  }

  @Get('sem-declaracao')
  semDeclaracao(): string {
    return 'não deveria chegar aqui';
  }
}

@Module({ controllers: [AuthFixtureController], providers: [UnidadeResolver] })
export class AuthFixtureModule {}
