import { Injectable, NotFoundException } from '@nestjs/common';
import type { LabUnitId, ResourceScope } from '@taxon/shared';
import { z } from 'zod';
import type { ResourceResolver } from '../../../core/auth/permission.decorators.js';
import type { AuthenticatedRequest } from '../../../core/auth/request-auth.js';
import { TenantDatabase } from '../../../core/db/tenant-database.js';
import { orderScope } from '../domain/order-scope.js';

const unidade = (valor: unknown): ResourceScope => {
  const id = z.uuid().safeParse(valor);
  return id.success ? { labUnitIds: [id.data as LabUnitId] } : {};
};

/** Pedido novo vale na unidade de processamento escolhida. */
@Injectable()
export class NewOrderScopeResolver implements ResourceResolver {
  resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
    const corpo: unknown = request.body;
    const alvo = typeof corpo === 'object' && corpo !== null ? corpo : {};
    return Promise.resolve(
      unidade('processingLabUnitId' in alvo ? alvo.processingLabUnitId : undefined),
    );
  }
}

/** Sem filtro de unidade a listagem é do tenant inteiro; com ele, vale só naquela unidade. */
@Injectable()
export class OrderListScopeResolver implements ResourceResolver {
  resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
    return Promise.resolve(unidade(request.query.labUnitId));
  }
}

/** Pedido existente: unidades, clínica e filial dele; de outro tenant (RLS) é 404. */
@Injectable()
export class OrderScopeResolver implements ResourceResolver {
  constructor(private readonly db: TenantDatabase) {}

  async resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
    const id = z.uuid().safeParse(request.params.id);
    if (!id.success) {
      throw new NotFoundException();
    }
    const { rows } = await this.db.run(request.auth.tenantId, (c) =>
      c.query<{
        origin_lab_unit_id: string;
        processing_lab_unit_id: string;
        clinic_id: string;
        clinic_branch_id: string;
      }>(
        `SELECT origin_lab_unit_id, processing_lab_unit_id, clinic_id, clinic_branch_id
           FROM exam_orders WHERE id = $1`,
        [id.data],
      ),
    );
    const o = rows[0];
    if (o === undefined) {
      throw new NotFoundException();
    }
    return orderScope({
      originLabUnitId: o.origin_lab_unit_id,
      processingLabUnitId: o.processing_lab_unit_id,
      clinicId: o.clinic_id,
      clinicBranchId: o.clinic_branch_id,
    });
  }
}
