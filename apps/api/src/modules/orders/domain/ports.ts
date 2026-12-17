import type {
  OrderItemStatus,
  OrderListQuery,
  OrderPriority,
  OrderStatus,
  OrderView,
  Page,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';

/** Filtros internos da listagem: paciente (histórico) e alcance do portal da clínica. */
export interface OrderFilter extends OrderListQuery {
  readonly patientId?: string;
  readonly reach?: {
    readonly clinicIds: readonly string[];
    readonly clinicBranchIds: readonly string[];
  };
}

export const ORDER_REPOSITORY = Symbol('OrderRepository');
export const REQUISITION_RENDERER = Symbol('RequisitionRenderer');

/** Exame pedido com o preço vigente resolvido (tabela da clínica → padrão). */
export interface PricedExam {
  readonly examId: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly priceTableItemId: string | null;
  readonly price: string | null;
}

export interface NewOrder {
  readonly clinicId: string;
  readonly clinicBranchId: string;
  readonly patientId: string;
  readonly requestingVetUserId: string;
  readonly createdBy: string;
  readonly processingLabUnitId: string;
  readonly priority: OrderPriority;
  readonly clinicalHistory: string | null;
  readonly requisitionToken: string;
  readonly items: readonly {
    readonly examId: string;
    readonly examName: string;
    readonly unitPrice: string;
    readonly priceTableItemId: string;
  }[];
}

/** Pedido travado (`FOR UPDATE`) com o que as transições precisam. */
export interface LockedOrder {
  readonly id: string;
  readonly status: OrderStatus;
  readonly originLabUnitId: string;
  readonly processingLabUnitId: string;
  readonly clinicId: string;
  readonly clinicBranchId: string;
  readonly items: readonly { readonly id: string; readonly status: OrderItemStatus }[];
}

export interface OrderRepository {
  isActiveLabUnit(tx: Transaction, labUnitId: string): Promise<boolean>;
  branchBelongsTo(tx: Transaction, clinicId: string, branchId: string): Promise<boolean>;
  patientBelongsTo(tx: Transaction, clinicId: string, patientId: string): Promise<boolean>;
  isEligibleVet(
    tx: Transaction,
    userId: string,
    clinicId: string,
    branchId: string,
  ): Promise<boolean>;
  priceExams(
    tx: Transaction,
    clinicId: string,
    examIds: readonly string[],
  ): Promise<readonly PricedExam[]>;
  create(tx: Transaction, tenantId: string, order: NewOrder): Promise<OrderView>;
  lock(tx: Transaction, id: string): Promise<LockedOrder | undefined>;
  markValidated(tx: Transaction, id: string, userId: string): Promise<void>;
  cancel(tx: Transaction, id: string, userId: string, reason: string): Promise<void>;
  updateStatus(tx: Transaction, id: string, status: OrderStatus): Promise<void>;
  /** Primeira amostra: pedido em análise, origem na unidade que recebeu e, no balcão, validado. */
  markReceived(
    tx: Transaction,
    id: string,
    originLabUnitId: string,
    implicitValidatorId: string | null,
  ): Promise<void>;
  findByRequisition(tx: Transaction, token: string): Promise<OrderView | undefined>;
  cancelItems(tx: Transaction, itemIds: readonly string[], reason: string): Promise<void>;
  find(tx: Transaction, id: string): Promise<OrderView | undefined>;
  list(tx: Transaction, query: OrderFilter): Promise<Page<OrderView>>;
  requisition(tx: Transaction, id: string): Promise<RequisitionData | undefined>;
}

/** Conteúdo da guia de requisição (D5). */
export interface RequisitionData {
  readonly status: OrderStatus;
  readonly validated: boolean;
  readonly orderNumber: number;
  readonly requisitionToken: string;
  readonly priority: OrderPriority;
  readonly labName: string;
  readonly clinicName: string;
  readonly branchName: string;
  readonly patientName: string;
  readonly speciesName: string;
  readonly vetName: string;
  readonly clinicalHistory: string | null;
  readonly exams: readonly {
    readonly name: string;
    readonly sampleType: string;
    readonly container: string | null;
    readonly instructions: string | null;
  }[];
}

export interface RequisitionRenderer {
  render(data: RequisitionData): Promise<Buffer>;
}
