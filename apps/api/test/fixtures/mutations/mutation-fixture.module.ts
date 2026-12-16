import {
  Body,
  Controller,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import type { LabUnitId, ResourceScope } from '@taxon/shared';
import { z } from 'zod';
import { AuditService } from '../../../src/core/audit/audit.service.js';
import { Mutation } from '../../../src/core/audit/mutation.decorator.js';
import {
  RequirePermission,
  type ResourceResolver,
} from '../../../src/core/auth/permission.decorators.js';
import type { AuthenticatedRequest } from '../../../src/core/auth/request-auth.js';
import { TenantDatabase } from '../../../src/core/db/tenant-database.js';
import { UnitOfWork } from '../../../src/core/db/unit-of-work.js';
import { ZodBodyPipe } from '../../../src/core/validation/zod-body.pipe.js';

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
    if (rows[0] === undefined) {
      throw new NotFoundException();
    }
    return { labUnitIds: [rows[0].id as LabUnitId] };
  }
}

/** Mutação de exemplo, no formato que todo caso de uso de escrita segue. */
@Injectable()
@Mutation({ entity: 'lab_unit', action: 'UPDATE' })
export class RenomearUnidadeUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
  ) {}

  async execute(id: string, nome: string): Promise<void> {
    await this.uow.run(async (tx) => {
      const { rows } = await tx.query<{ name: string }>(
        'SELECT name FROM lab_units WHERE id = $1 FOR UPDATE',
        [id],
      );
      await tx.query('UPDATE lab_units SET name = $2 WHERE id = $1', [id, nome]);
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: { name: rows[0]?.name },
        newData: { name: nome },
      });
    });
  }
}

const corpo = z.object({ name: z.string().min(1) });

@Controller('fx-mutacao')
class MutationFixtureController {
  constructor(private readonly renomear: RenomearUnidadeUseCase) {}

  @Post('unidades/:id/nome')
  @HttpCode(204)
  @RequirePermission('lab_unit.manage', UnidadeResolver)
  async nome(
    @Param('id') id: string,
    @Body(new ZodBodyPipe(corpo)) body: z.infer<typeof corpo>,
  ): Promise<void> {
    await this.renomear.execute(id, body.name);
  }
}

@Module({
  controllers: [MutationFixtureController],
  providers: [UnidadeResolver, RenomearUnidadeUseCase],
})
export class MutationFixtureModule {}
