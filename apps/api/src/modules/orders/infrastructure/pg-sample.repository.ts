import { Inject, Injectable } from '@nestjs/common';
import {
  formatSampleCode,
  type OrderItemStatus,
  type SampleRejectionReason,
  type SampleStatus,
  type SampleView,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import type {
  CustodyEvent,
  LabelData,
  LockedSample,
  NewSample,
  ReceivableItem,
  SampleRepository,
} from '../domain/sample-ports.js';

interface SampleRow {
  readonly id: string;
  readonly order_id: string;
  readonly sample_type_id: string;
  readonly sample_code: string;
  readonly qr_payload: string;
  readonly collected_at: Date;
  readonly received_at: Date;
  readonly received_by: string;
  readonly current_lab_unit_id: string;
  readonly status: SampleStatus;
  readonly rejection_reason_code: SampleRejectionReason | null;
  readonly rejection_notes: string | null;
  readonly order_item_ids: string[];
}

const SELECT_SAMPLE = `
  SELECT s.id, s.order_id, s.sample_type_id, s.sample_code, s.qr_payload, s.collected_at,
         s.received_at, s.received_by, s.current_lab_unit_id, s.status, s.rejection_reason_code,
         s.rejection_notes,
         coalesce((SELECT array_agg(soi.order_item_id ORDER BY soi.order_item_id)
                     FROM sample_order_items soi WHERE soi.sample_id = s.id), '{}') AS order_item_ids
    FROM samples s`;

const toView = (r: SampleRow): SampleView => ({
  id: r.id,
  orderId: r.order_id,
  sampleTypeId: r.sample_type_id,
  sampleCode: r.sample_code,
  qrPayload: r.qr_payload,
  collectedAt: r.collected_at.toISOString(),
  receivedAt: r.received_at.toISOString(),
  receivedBy: r.received_by,
  currentLabUnitId: r.current_lab_unit_id,
  status: r.status,
  rejectionReasonCode: r.rejection_reason_code,
  rejectionNotes: r.rejection_notes,
  orderItemIds: r.order_item_ids,
});

/** Estados em que a amostra ainda serve ao exame (não rejeitada nem descartada). */
const VALIDAS = `('RECEBIDA', 'EM_TRANSITO', 'EM_PROCESSAMENTO')`;

@Injectable()
export class PgSampleRepository implements SampleRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async receivableItems(tx: Transaction, orderId: string): Promise<readonly ReceivableItem[]> {
    const { rows } = await tx.query<{
      id: string;
      status: OrderItemStatus;
      sample_type_id: string;
    }>(
      `SELECT i.id, i.status, e.sample_type_id
         FROM exam_order_items i JOIN exams e ON e.id = i.exam_id
        WHERE i.order_id = $1 ORDER BY i.id`,
      [orderId],
    );
    return rows.map((r) => ({ id: r.id, status: r.status, sampleTypeId: r.sample_type_id }));
  }

  async create(tx: Transaction, tenantId: string, sample: NewSample): Promise<string> {
    const { rows } = await tx.query<{ code: string; dia: string }>(
      `SELECT u.code, to_char(now() AT TIME ZONE t.timezone, 'YYMMDD') AS dia
         FROM lab_units u JOIN tenants t ON t.id = u.tenant_id
        WHERE u.id = $1`,
      [sample.labUnitId],
    );
    const { code, dia } = rows[0] ?? { code: '', dia: '' };
    // Contador por unidade e dia no fuso do laboratório; o upsert serializa a sequência.
    const contador = await tx.query<{ value: string }>(
      `INSERT INTO tenant_counters (tenant_id, key, value) VALUES ($1, $2, 1)
       ON CONFLICT (tenant_id, key) DO UPDATE SET value = tenant_counters.value + 1
       RETURNING value`,
      [tenantId, `sample:${sample.labUnitId}:${dia}`],
    );
    const id = this.ids.next();
    await tx.query(
      `INSERT INTO samples
         (tenant_id, id, order_id, sample_type_id, sample_code, qr_payload, collected_at,
          received_by, current_lab_unit_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        tenantId,
        id,
        sample.orderId,
        sample.sampleTypeId,
        formatSampleCode(code, dia, Number(contador.rows[0]?.value)),
        sample.qrPayload,
        sample.collectedAt,
        sample.receivedBy,
        sample.labUnitId,
      ],
    );
    for (const itemId of sample.orderItemIds) {
      await tx.query(
        'INSERT INTO sample_order_items (tenant_id, sample_id, order_item_id) VALUES ($1, $2, $3)',
        [tenantId, id, itemId],
      );
    }
    await this.custody(tx, tenantId, id, {
      type: 'RECEBIDA',
      fromUnitId: null,
      toUnitId: sample.labUnitId,
      actorUserId: sample.receivedBy,
      notes: null,
    });
    return id;
  }

  async startItems(tx: Transaction, itemIds: readonly string[]): Promise<void> {
    await tx.query(
      `UPDATE exam_order_items i
          SET status = 'EM_ANALISE', updated_at = now(),
              due_at = coalesce(i.due_at, now() + interval '1 hour' * e.turnaround_hours
                / CASE WHEN o.priority = 'URGENTE' THEN e.urgent_factor::float8 ELSE 1 END)
         FROM exams e, exam_orders o
        WHERE i.id = ANY($1::uuid[]) AND e.id = i.exam_id AND o.id = i.order_id`,
      [itemIds],
    );
  }

  async setItemsStatus(
    tx: Transaction,
    itemIds: readonly string[],
    status: OrderItemStatus,
  ): Promise<void> {
    await tx.query(
      'UPDATE exam_order_items SET status = $2, updated_at = now() WHERE id = ANY($1::uuid[])',
      [itemIds, status],
    );
  }

  async lock(tx: Transaction, id: string): Promise<LockedSample | undefined> {
    const { rows } = await tx.query<{
      id: string;
      order_id: string;
      status: SampleStatus;
      current_lab_unit_id: string;
      destination: string | null;
      clinic_id: string;
      clinic_branch_id: string;
    }>(
      `SELECT s.id, s.order_id, s.status, s.current_lab_unit_id, o.clinic_id, o.clinic_branch_id,
              CASE WHEN s.status = 'EM_TRANSITO' THEN (
                SELECT c.to_unit_id FROM sample_custody_events c
                 WHERE c.sample_id = s.id AND c.event_type = 'ENVIADA'
                 ORDER BY c.occurred_at DESC, c.id DESC LIMIT 1) END AS destination
         FROM samples s JOIN exam_orders o ON o.id = s.order_id
        WHERE s.id = $1
          FOR UPDATE OF s`,
      [id],
    );
    const s = rows[0];
    return s === undefined
      ? undefined
      : {
          id: s.id,
          orderId: s.order_id,
          status: s.status,
          currentLabUnitId: s.current_lab_unit_id,
          destinationLabUnitId: s.destination,
          clinicId: s.clinic_id,
          clinicBranchId: s.clinic_branch_id,
        };
  }

  async moveTo(
    tx: Transaction,
    id: string,
    tenantId: string,
    change: { readonly status: SampleStatus; readonly currentLabUnitId?: string },
    event: CustodyEvent,
  ): Promise<void> {
    await tx.query(
      `UPDATE samples
          SET status = $2, current_lab_unit_id = coalesce($3, current_lab_unit_id),
              updated_at = now()
        WHERE id = $1`,
      [id, change.status, change.currentLabUnitId ?? null],
    );
    await this.custody(tx, tenantId, id, event);
  }

  async reject(
    tx: Transaction,
    id: string,
    tenantId: string,
    reason: { readonly code: SampleRejectionReason; readonly notes: string | null },
    event: CustodyEvent,
  ): Promise<void> {
    await tx.query(
      `UPDATE samples
          SET status = 'REJEITADA', rejection_reason_code = $2, rejection_notes = $3,
              updated_at = now()
        WHERE id = $1`,
      [id, reason.code, reason.notes],
    );
    await this.custody(tx, tenantId, id, event);
  }

  async itemsLeftWithoutSample(tx: Transaction, sampleId: string): Promise<readonly string[]> {
    const { rows } = await tx.query<{ id: string }>(
      `SELECT i.id
         FROM sample_order_items soi JOIN exam_order_items i ON i.id = soi.order_item_id
        WHERE soi.sample_id = $1 AND i.status = 'EM_ANALISE'
          AND NOT EXISTS (
            SELECT 1 FROM sample_order_items outro JOIN samples s ON s.id = outro.sample_id
             WHERE outro.order_item_id = i.id AND s.id <> $1 AND s.status IN ${VALIDAS})
        ORDER BY i.id`,
      [sampleId],
    );
    return rows.map((r) => r.id);
  }

  async find(tx: Transaction, id: string): Promise<SampleView | undefined> {
    const { rows } = await tx.query<SampleRow>(`${SELECT_SAMPLE} WHERE s.id = $1`, [id]);
    const s = rows[0];
    return s === undefined ? undefined : toView(s);
  }

  async findByQr(tx: Transaction, qrPayload: string): Promise<SampleView | undefined> {
    const { rows } = await tx.query<SampleRow>(`${SELECT_SAMPLE} WHERE s.qr_payload = $1`, [
      qrPayload,
    ]);
    const s = rows[0];
    return s === undefined ? undefined : toView(s);
  }

  async label(tx: Transaction, id: string): Promise<LabelData | undefined> {
    const { rows } = await tx.query<{
      sample_code: string;
      qr_payload: string;
      patient_name: string;
      species_name: string;
      sample_type_name: string;
      received_at: Date;
      timezone: string;
    }>(
      `SELECT s.sample_code, s.qr_payload, p.name AS patient_name, sp.common_name AS species_name,
              st.name AS sample_type_name, s.received_at, t.timezone
         FROM samples s
         JOIN tenants t ON t.id = s.tenant_id
         JOIN exam_orders o ON o.id = s.order_id
         JOIN patients p ON p.id = o.patient_id
         JOIN species sp ON sp.id = p.species_id
         JOIN sample_types st ON st.id = s.sample_type_id
        WHERE s.id = $1`,
      [id],
    );
    const r = rows[0];
    return r === undefined
      ? undefined
      : {
          sampleCode: r.sample_code,
          qrPayload: r.qr_payload,
          patientName: r.patient_name,
          speciesName: r.species_name,
          sampleTypeName: r.sample_type_name,
          receivedAt: r.received_at,
          timezone: r.timezone,
        };
  }

  private async custody(
    tx: Transaction,
    tenantId: string,
    sampleId: string,
    e: CustodyEvent | (Omit<CustodyEvent, 'type'> & { readonly type: 'RECEBIDA' }),
  ): Promise<void> {
    await tx.query(
      `INSERT INTO sample_custody_events
         (tenant_id, id, sample_id, event_type, from_unit_id, to_unit_id, actor_user_id, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        tenantId,
        this.ids.next(),
        sampleId,
        e.type,
        e.fromUnitId,
        e.toUnitId,
        e.actorUserId,
        e.notes,
      ],
    );
  }
}
