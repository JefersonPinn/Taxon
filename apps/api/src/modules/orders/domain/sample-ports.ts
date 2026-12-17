import type {
  OrderItemStatus,
  SampleRejectionReason,
  SampleStatus,
  SampleView,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';

export const SAMPLE_REPOSITORY = Symbol('SampleRepository');
export const LABEL_RENDERER = Symbol('LabelRenderer');

/** Item do pedido com o tipo de amostra do exame, para conferir o tubo. */
export interface ReceivableItem {
  readonly id: string;
  readonly status: OrderItemStatus;
  readonly sampleTypeId: string;
}

export interface NewSample {
  readonly orderId: string;
  readonly sampleTypeId: string;
  readonly collectedAt: string;
  readonly labUnitId: string;
  readonly receivedBy: string;
  readonly qrPayload: string;
  readonly orderItemIds: readonly string[];
}

/** Amostra travada (`FOR UPDATE`) com o escopo do pedido e o destino, se estiver em trânsito. */
export interface LockedSample {
  readonly id: string;
  readonly orderId: string;
  readonly status: SampleStatus;
  readonly currentLabUnitId: string;
  readonly destinationLabUnitId: string | null;
  readonly clinicId: string;
  readonly clinicBranchId: string;
}

export interface CustodyEvent {
  readonly type: 'ENVIADA' | 'RECEBIDA_NA_UNIDADE' | 'REJEITADA' | 'DESCARTADA';
  readonly fromUnitId: string | null;
  readonly toUnitId: string | null;
  readonly actorUserId: string;
  readonly notes: string | null;
}

export interface SampleRepository {
  receivableItems(tx: Transaction, orderId: string): Promise<readonly ReceivableItem[]>;
  /** Gera código e QR, vincula os itens e registra a custódia RECEBIDA. */
  create(tx: Transaction, tenantId: string, sample: NewSample): Promise<string>;
  /** Itens passam a EM_ANALISE; o prazo conta do primeiro recebimento. */
  startItems(tx: Transaction, itemIds: readonly string[]): Promise<void>;
  setItemsStatus(
    tx: Transaction,
    itemIds: readonly string[],
    status: OrderItemStatus,
  ): Promise<void>;
  lock(tx: Transaction, id: string): Promise<LockedSample | undefined>;
  moveTo(
    tx: Transaction,
    id: string,
    tenantId: string,
    change: { readonly status: SampleStatus; readonly currentLabUnitId?: string },
    event: CustodyEvent,
  ): Promise<void>;
  reject(
    tx: Transaction,
    id: string,
    tenantId: string,
    reason: { readonly code: SampleRejectionReason; readonly notes: string | null },
    event: CustodyEvent,
  ): Promise<void>;
  /** Itens desta amostra em análise que não têm outra amostra válida. */
  itemsLeftWithoutSample(tx: Transaction, sampleId: string): Promise<readonly string[]>;
  find(tx: Transaction, id: string): Promise<SampleView | undefined>;
  findByQr(tx: Transaction, qrPayload: string): Promise<SampleView | undefined>;
  label(tx: Transaction, id: string): Promise<LabelData | undefined>;
}

/** Etiqueta térmica 50×25 mm (§8.3): o QR leva só o token. */
export interface LabelData {
  readonly sampleCode: string;
  readonly qrPayload: string;
  readonly patientName: string;
  readonly speciesName: string;
  readonly sampleTypeName: string;
  readonly receivedAt: Date;
  readonly timezone: string;
}

export interface LabelRenderer {
  pdf(data: LabelData): Promise<Buffer>;
  zpl(data: LabelData): string;
}
