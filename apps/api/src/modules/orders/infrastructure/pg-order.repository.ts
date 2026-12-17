import { Inject, Injectable } from '@nestjs/common';
import type { OrderItemStatus, OrderPriority, OrderStatus, OrderView, Page } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import type {
  LockedOrder,
  NewOrder,
  OrderFilter,
  OrderRepository,
  PricedExam,
  RequisitionData,
} from '../domain/ports.js';

interface OrderRow {
  readonly id: string;
  readonly order_number: string;
  readonly status: OrderStatus;
  readonly priority: OrderPriority;
  readonly clinic_id: string;
  readonly clinic_branch_id: string;
  readonly patient_id: string;
  readonly requesting_vet_user_id: string;
  readonly created_by: string;
  readonly origin_lab_unit_id: string;
  readonly processing_lab_unit_id: string;
  readonly clinical_history: string | null;
  readonly validated_at: Date | null;
  readonly cancel_reason: string | null;
  readonly created_at: Date;
}

interface ItemRow {
  readonly id: string;
  readonly order_id: string;
  readonly exam_id: string;
  readonly exam_name_snapshot: string;
  readonly unit_price_snapshot: string;
  readonly status: OrderItemStatus;
  readonly due_at: Date | null;
  readonly cancel_reason: string | null;
}

const COLUNAS = `id, order_number, status, priority, clinic_id, clinic_branch_id, patient_id,
  requesting_vet_user_id, created_by, origin_lab_unit_id, processing_lab_unit_id,
  clinical_history, validated_at, cancel_reason, created_at`;

const toView = (o: OrderRow, itens: readonly ItemRow[]): OrderView => ({
  id: o.id,
  orderNumber: Number(o.order_number),
  status: o.status,
  priority: o.priority,
  clinicId: o.clinic_id,
  clinicBranchId: o.clinic_branch_id,
  patientId: o.patient_id,
  requestingVetUserId: o.requesting_vet_user_id,
  createdBy: o.created_by,
  originLabUnitId: o.origin_lab_unit_id,
  processingLabUnitId: o.processing_lab_unit_id,
  clinicalHistory: o.clinical_history,
  validatedAt: o.validated_at?.toISOString() ?? null,
  cancelReason: o.cancel_reason,
  createdAt: o.created_at.toISOString(),
  items: itens
    .filter((i) => i.order_id === o.id)
    .map((i) => ({
      id: i.id,
      examId: i.exam_id,
      examName: i.exam_name_snapshot,
      unitPrice: i.unit_price_snapshot,
      status: i.status,
      dueAt: i.due_at?.toISOString() ?? null,
      cancelReason: i.cancel_reason,
    })),
});

/** Preço vigente agora: aberto e já iniciado (PLANEJAMENTO §15, preços com vigência). */
export const VIGENTE = (alias: string) =>
  `${alias}.valid_from <= now() AND (${alias}.valid_to IS NULL OR ${alias}.valid_to > now())`;

@Injectable()
export class PgOrderRepository implements OrderRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async isActiveLabUnit(tx: Transaction, labUnitId: string): Promise<boolean> {
    const { rowCount } = await tx.query('SELECT 1 FROM lab_units WHERE id = $1 AND is_active', [
      labUnitId,
    ]);
    return rowCount === 1;
  }

  async branchBelongsTo(tx: Transaction, clinicId: string, branchId: string): Promise<boolean> {
    const { rowCount } = await tx.query(
      'SELECT 1 FROM clinic_branches WHERE id = $1 AND clinic_id = $2',
      [branchId, clinicId],
    );
    return rowCount === 1;
  }

  async patientBelongsTo(tx: Transaction, clinicId: string, patientId: string): Promise<boolean> {
    const { rowCount } = await tx.query('SELECT 1 FROM patients WHERE id = $1 AND clinic_id = $2', [
      patientId,
      clinicId,
    ]);
    return rowCount === 1;
  }

  /**
   * Vet da clínica com perfil na clínica ou na filial do pedido e credencial ativa: cadastrada,
   * não suspensa e dentro da validade (a verificação só é exigida para assinar).
   */
  async isEligibleVet(
    tx: Transaction,
    userId: string,
    clinicId: string,
    branchId: string,
  ): Promise<boolean> {
    const { rowCount } = await tx.query(
      `SELECT 1
         FROM memberships m
        WHERE m.user_id = $1 AND m.member_type = 'CLINIC' AND m.status = 'ATIVO'
          AND EXISTS (
            SELECT 1 FROM membership_profiles mp
             WHERE mp.membership_id = m.id
               AND ((mp.scope_type = 'CLINIC' AND mp.clinic_id = $2)
                 OR (mp.scope_type = 'CLINIC_BRANCH' AND mp.clinic_branch_id = $3)))
          AND EXISTS (
            SELECT 1 FROM professional_credentials pc JOIN tenants t ON t.id = pc.tenant_id
             WHERE pc.user_id = m.user_id AND pc.status IN ('PENDENTE', 'VERIFICADA')
               AND (pc.valid_until IS NULL
                 OR pc.valid_until >= (now() AT TIME ZONE t.timezone)::date))`,
      [userId, clinicId, branchId],
    );
    return rowCount === 1;
  }

  async priceExams(
    tx: Transaction,
    clinicId: string,
    examIds: readonly string[],
  ): Promise<readonly PricedExam[]> {
    const { rows } = await tx.query<{
      exam_id: string;
      name: string;
      is_active: boolean;
      price_table_item_id: string | null;
      price: string | null;
    }>(
      `SELECT e.id AS exam_id, e.name, e.is_active,
              coalesce(pc.id, pd.id) AS price_table_item_id,
              coalesce(pc.price, pd.price)::text AS price
         FROM exams e
         LEFT JOIN clinics c ON c.id = $1
         LEFT JOIN price_table_items pc
           ON pc.price_table_id = c.price_table_id AND pc.exam_id = e.id AND ${VIGENTE('pc')}
         LEFT JOIN price_tables dt ON dt.is_default
         LEFT JOIN price_table_items pd
           ON pd.price_table_id = dt.id AND pd.exam_id = e.id AND ${VIGENTE('pd')}
        WHERE e.id = ANY($2::uuid[])`,
      [clinicId, examIds],
    );
    return rows.map((r) => ({
      examId: r.exam_id,
      name: r.name,
      isActive: r.is_active,
      priceTableItemId: r.price_table_item_id,
      price: r.price,
    }));
  }

  async create(tx: Transaction, tenantId: string, order: NewOrder): Promise<OrderView> {
    const id = this.ids.next();
    // Contador por laboratório: o upsert trava a linha e serializa a numeração.
    const { rows } = await tx.query<{ value: string }>(
      `INSERT INTO tenant_counters (tenant_id, key, value) VALUES ($1, 'exam_order', 1)
       ON CONFLICT (tenant_id, key) DO UPDATE SET value = tenant_counters.value + 1
       RETURNING value`,
      [tenantId],
    );
    await tx.query(
      `INSERT INTO exam_orders
         (tenant_id, id, order_number, clinic_id, clinic_branch_id, patient_id,
          requesting_vet_user_id, created_by, origin_lab_unit_id, processing_lab_unit_id,
          priority, clinical_history, requisition_token)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $10, $11, $12)`,
      [
        tenantId,
        id,
        rows[0]?.value,
        order.clinicId,
        order.clinicBranchId,
        order.patientId,
        order.requestingVetUserId,
        order.createdBy,
        order.processingLabUnitId,
        order.priority,
        order.clinicalHistory,
        order.requisitionToken,
      ],
    );
    for (const item of order.items) {
      await tx.query(
        `INSERT INTO exam_order_items
           (tenant_id, id, order_id, exam_id, exam_name_snapshot, unit_price_snapshot,
            price_table_item_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          tenantId,
          this.ids.next(),
          id,
          item.examId,
          item.examName,
          item.unitPrice,
          item.priceTableItemId,
        ],
      );
    }
    return await this.load(tx, id);
  }

  async lock(tx: Transaction, id: string): Promise<LockedOrder | undefined> {
    const { rows } = await tx.query<OrderRow>(
      `SELECT ${COLUNAS} FROM exam_orders WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const o = rows[0];
    if (o === undefined) {
      return undefined;
    }
    const itens = await tx.query<{ id: string; status: OrderItemStatus }>(
      'SELECT id, status FROM exam_order_items WHERE order_id = $1 ORDER BY id FOR UPDATE',
      [id],
    );
    return {
      id: o.id,
      status: o.status,
      originLabUnitId: o.origin_lab_unit_id,
      processingLabUnitId: o.processing_lab_unit_id,
      clinicId: o.clinic_id,
      clinicBranchId: o.clinic_branch_id,
      items: itens.rows,
    };
  }

  async markValidated(tx: Transaction, id: string, userId: string): Promise<void> {
    await tx.query(
      `UPDATE exam_orders
          SET status = 'AGUARDANDO_COLETA', validated_by = $2, validated_at = now(),
              updated_at = now()
        WHERE id = $1`,
      [id, userId],
    );
  }

  async cancel(tx: Transaction, id: string, userId: string, reason: string): Promise<void> {
    await tx.query(
      `UPDATE exam_orders
          SET status = 'CANCELADO', cancel_reason = $3, cancelled_by = $2, cancelled_at = now(),
              updated_at = now()
        WHERE id = $1`,
      [id, userId, reason],
    );
  }

  async updateStatus(tx: Transaction, id: string, status: OrderStatus): Promise<void> {
    await tx.query('UPDATE exam_orders SET status = $2, updated_at = now() WHERE id = $1', [
      id,
      status,
    ]);
  }

  async markReceived(
    tx: Transaction,
    id: string,
    originLabUnitId: string,
    implicitValidatorId: string | null,
  ): Promise<void> {
    await tx.query(
      `UPDATE exam_orders
          SET status = 'EM_ANALISE', origin_lab_unit_id = $2,
              validated_by = coalesce(validated_by, $3),
              validated_at = CASE WHEN $3::uuid IS NULL THEN validated_at ELSE now() END,
              updated_at = now()
        WHERE id = $1`,
      [id, originLabUnitId, implicitValidatorId],
    );
  }

  async findByRequisition(tx: Transaction, token: string): Promise<OrderView | undefined> {
    const { rows } = await tx.query<{ id: string }>(
      'SELECT id FROM exam_orders WHERE requisition_token = $1',
      [token],
    );
    const id = rows[0]?.id;
    return id === undefined ? undefined : await this.find(tx, id);
  }

  async cancelItems(tx: Transaction, itemIds: readonly string[], reason: string): Promise<void> {
    await tx.query(
      `UPDATE exam_order_items SET status = 'CANCELADO', cancel_reason = $2, updated_at = now()
        WHERE id = ANY($1::uuid[])`,
      [itemIds, reason],
    );
  }

  async find(tx: Transaction, id: string): Promise<OrderView | undefined> {
    const { rows } = await tx.query<OrderRow>(`SELECT ${COLUNAS} FROM exam_orders WHERE id = $1`, [
      id,
    ]);
    const o = rows[0];
    return o === undefined ? undefined : toView(o, await this.items(tx, [o.id]));
  }

  async list(tx: Transaction, query: OrderFilter): Promise<Page<OrderView>> {
    const { rows } = await tx.query<OrderRow>(
      `SELECT ${COLUNAS} FROM exam_orders
        WHERE ($1::uuid IS NULL OR id < $1::uuid)
          AND ($2::text IS NULL OR status = $2)
          AND ($3::uuid IS NULL OR clinic_id = $3)
          AND ($4::uuid IS NULL OR processing_lab_unit_id = $4 OR origin_lab_unit_id = $4)
          AND ($6::uuid IS NULL OR patient_id = $6)
          AND ($7::uuid[] IS NULL OR clinic_id = ANY($7) OR clinic_branch_id = ANY($8::uuid[]))
        ORDER BY id DESC
        LIMIT $5`,
      [
        query.cursor ?? null,
        query.status ?? null,
        query.clinicId ?? null,
        query.labUnitId ?? null,
        query.limit + 1,
        query.patientId ?? null,
        query.reach?.clinicIds ?? null,
        query.reach?.clinicBranchIds ?? [],
      ],
    );
    const pagina = rows.slice(0, query.limit);
    const itens = await this.items(
      tx,
      pagina.map((o) => o.id),
    );
    const temMais = rows.length > query.limit;
    return {
      items: pagina.map((o) => toView(o, itens)),
      nextCursor: temMais ? (pagina.at(-1)?.id ?? null) : null,
    };
  }

  async requisition(tx: Transaction, id: string): Promise<RequisitionData | undefined> {
    const { rows } = await tx.query<{
      status: OrderStatus;
      validated: boolean;
      order_number: string;
      requisition_token: string;
      priority: OrderPriority;
      lab_name: string;
      clinic_name: string;
      branch_name: string;
      patient_name: string;
      species_name: string;
      vet_name: string;
      clinical_history: string | null;
    }>(
      `SELECT o.status, o.validated_at IS NOT NULL AS validated, o.order_number,
              o.requisition_token, o.priority, t.trade_name AS lab_name,
              c.trade_name AS clinic_name, b.name AS branch_name, p.name AS patient_name,
              s.common_name AS species_name, u.name AS vet_name, o.clinical_history
         FROM exam_orders o
         JOIN tenants t ON t.id = o.tenant_id
         JOIN clinics c ON c.id = o.clinic_id
         JOIN clinic_branches b ON b.id = o.clinic_branch_id
         JOIN patients p ON p.id = o.patient_id
         JOIN species s ON s.id = p.species_id
         JOIN users u ON u.id = o.requesting_vet_user_id
        WHERE o.id = $1`,
      [id],
    );
    const o = rows[0];
    if (o === undefined) {
      return undefined;
    }
    const exames = await tx.query<{
      name: string;
      sample_type: string;
      container: string | null;
      instructions: string | null;
    }>(
      `SELECT i.exam_name_snapshot AS name, st.name AS sample_type, st.container, st.instructions
         FROM exam_order_items i
         JOIN exams e ON e.id = i.exam_id
         JOIN sample_types st ON st.id = e.sample_type_id
        WHERE i.order_id = $1 AND i.status <> 'CANCELADO'
        ORDER BY i.id`,
      [id],
    );
    return {
      status: o.status,
      validated: o.validated,
      orderNumber: Number(o.order_number),
      requisitionToken: o.requisition_token,
      priority: o.priority,
      labName: o.lab_name,
      clinicName: o.clinic_name,
      branchName: o.branch_name,
      patientName: o.patient_name,
      speciesName: o.species_name,
      vetName: o.vet_name,
      clinicalHistory: o.clinical_history,
      exams: exames.rows.map((e) => ({
        name: e.name,
        sampleType: e.sample_type,
        container: e.container,
        instructions: e.instructions,
      })),
    };
  }

  private async items(tx: Transaction, orderIds: readonly string[]): Promise<readonly ItemRow[]> {
    if (orderIds.length === 0) {
      return [];
    }
    const { rows } = await tx.query<ItemRow>(
      `SELECT id, order_id, exam_id, exam_name_snapshot, unit_price_snapshot::text, status,
              due_at, cancel_reason
         FROM exam_order_items WHERE order_id = ANY($1::uuid[]) ORDER BY id`,
      [orderIds],
    );
    return rows;
  }

  private async load(tx: Transaction, id: string): Promise<OrderView> {
    const pedido = await this.find(tx, id);
    if (pedido === undefined) {
      throw new Error('pedido não retornado pelo banco');
    }
    return pedido;
  }
}
