import { Injectable, NotFoundException } from '@nestjs/common';
import type { ResourceScope } from '@taxon/shared';
import { z } from 'zod';
import type { ResourceResolver } from '../../../core/auth/permission.decorators.js';
import type { AuthenticatedRequest } from '../../../core/auth/request-auth.js';
import { TenantDatabase } from '../../../core/db/tenant-database.js';
import { orderScope } from '../domain/order-scope.js';
import { sampleScope } from '../domain/sample-scope.js';

interface PedidoRow {
  readonly origin_lab_unit_id: string;
  readonly processing_lab_unit_id: string;
  readonly clinic_id: string;
  readonly clinic_branch_id: string;
}

interface AmostraRow {
  readonly current_lab_unit_id: string;
  readonly destination: string | null;
  readonly clinic_id: string;
  readonly clinic_branch_id: string;
}

const AMOSTRA = `
  SELECT s.current_lab_unit_id, o.clinic_id, o.clinic_branch_id,
         CASE WHEN s.status = 'EM_TRANSITO' THEN (
           SELECT c.to_unit_id FROM sample_custody_events c
            WHERE c.sample_id = s.id AND c.event_type = 'ENVIADA'
            ORDER BY c.occurred_at DESC, c.id DESC LIMIT 1) END AS destination
    FROM samples s JOIN exam_orders o ON o.id = s.order_id`;

const doPedido = (o: PedidoRow): ResourceScope =>
  orderScope({
    originLabUnitId: o.origin_lab_unit_id,
    processingLabUnitId: o.processing_lab_unit_id,
    clinicId: o.clinic_id,
    clinicBranchId: o.clinic_branch_id,
  });

const daAmostra = (a: AmostraRow, unidade: string): ResourceScope =>
  sampleScope(unidade, { clinicId: a.clinic_id, clinicBranchId: a.clinic_branch_id });

@Injectable()
abstract class TenantLookup {
  constructor(protected readonly db: TenantDatabase) {}

  /** Linha visível no tenant (RLS) ou 404. */
  protected async one<T>(
    request: AuthenticatedRequest,
    sql: string,
    params: readonly unknown[],
  ): Promise<T> {
    const { rows } = await this.db.run(request.auth.tenantId, (c) =>
      c.query<T & object>(sql, [...params]),
    );
    const linha = rows[0];
    if (linha === undefined) {
      throw new NotFoundException();
    }
    return linha;
  }

  protected uuid(valor: unknown): string {
    const id = z.uuid().safeParse(valor);
    if (!id.success) {
      throw new NotFoundException();
    }
    return id.data;
  }
}

/** Guia lida pelo QR: escopo do pedido dono do token. */
@Injectable()
export class RequisitionScopeResolver extends TenantLookup implements ResourceResolver {
  async resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
    return doPedido(
      await this.one<PedidoRow>(
        request,
        `SELECT origin_lab_unit_id, processing_lab_unit_id, clinic_id, clinic_branch_id
           FROM exam_orders WHERE requisition_token = $1`,
        [String(request.params.token)],
      ),
    );
  }
}

/** Recebimento: vale na unidade que recebe, para a clínica e a filial do pedido. */
@Injectable()
export class ReceiveSamplesScopeResolver extends TenantLookup implements ResourceResolver {
  async resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
    const pedido = await this.one<PedidoRow>(
      request,
      `SELECT origin_lab_unit_id, processing_lab_unit_id, clinic_id, clinic_branch_id
         FROM exam_orders WHERE id = $1`,
      [this.uuid(request.params.id)],
    );
    const corpo: unknown = request.body;
    const alvo = typeof corpo === 'object' && corpo !== null ? corpo : {};
    const unidade = z.uuid().safeParse('labUnitId' in alvo ? alvo.labUnitId : undefined);
    return unidade.success
      ? sampleScope(unidade.data, {
          clinicId: pedido.clinic_id,
          clinicBranchId: pedido.clinic_branch_id,
        })
      : {};
  }
}

/** Exame do pedido: escopo do pedido dono do item. */
@Injectable()
export class OrderItemScopeResolver extends TenantLookup implements ResourceResolver {
  async resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
    return doPedido(
      await this.one<PedidoRow>(
        request,
        `SELECT o.origin_lab_unit_id, o.processing_lab_unit_id, o.clinic_id, o.clinic_branch_id
           FROM exam_order_items i JOIN exam_orders o ON o.id = i.order_id WHERE i.id = $1`,
        [this.uuid(request.params.id)],
      ),
    );
  }
}

/** Amostra pelo id: unidade onde ela está agora. */
@Injectable()
export class SampleScopeResolver extends TenantLookup implements ResourceResolver {
  async resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
    const a = await this.one<AmostraRow>(request, `${AMOSTRA} WHERE s.id = $1`, [
      this.uuid(request.params.id),
    ]);
    return daAmostra(a, a.current_lab_unit_id);
  }
}

/** Chegada na unidade: vale na unidade de destino do envio. */
@Injectable()
export class SampleDestinationScopeResolver extends TenantLookup implements ResourceResolver {
  async resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
    const a = await this.one<AmostraRow>(request, `${AMOSTRA} WHERE s.id = $1`, [
      this.uuid(request.params.id),
    ]);
    return daAmostra(a, a.destination ?? a.current_lab_unit_id);
  }
}

/** Amostra pelo QR da etiqueta; de outro tenant é 404 (RN-SMP-03). */
@Injectable()
export class SampleQrScopeResolver extends TenantLookup implements ResourceResolver {
  async resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
    const a = await this.one<AmostraRow>(request, `${AMOSTRA} WHERE s.qr_payload = $1`, [
      String(request.params.payload),
    ]);
    return daAmostra(a, a.current_lab_unit_id);
  }
}
