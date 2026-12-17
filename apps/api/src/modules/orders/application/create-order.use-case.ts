import { Inject, Injectable } from '@nestjs/common';
import type { CreateOrderRequest, OrderView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { TOKEN_GENERATOR, type TokenGenerator } from '../../../core/crypto/token-generator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { Outbox } from '../../../core/outbox/outbox.js';
import {
  OrderBranchInvalidError,
  OrderExamInvalidError,
  OrderLabUnitInvalidError,
  OrderPatientInvalidError,
  PriceNotFoundError,
  RequestingVetInvalidError,
} from '../domain/errors.js';
import { ORDER_REPOSITORY, type NewOrder, type OrderRepository } from '../domain/ports.js';

/**
 * Abre o pedido SOLICITADO (PLANEJAMENTO §8.2): confere unidade, filial, paciente e vet
 * solicitante (RN-ORD-03), congela o preço de cada exame (RN-ORD-01, 02) e avisa a triagem
 * do laboratório pelo outbox (RN-ORD-04).
 */
@Injectable()
@Mutation({ entity: 'exam_order', action: 'CREATE' })
export class CreateOrderUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly outbox: Outbox,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
  ) {}

  async execute(input: CreateOrderRequest): Promise<OrderView> {
    return await this.uow.run(async (tx, actor) => {
      const { clinicId, clinicBranchId } = input;
      if (!(await this.orders.isActiveLabUnit(tx, input.processingLabUnitId))) {
        throw new OrderLabUnitInvalidError();
      }
      if (!(await this.orders.branchBelongsTo(tx, clinicId, clinicBranchId))) {
        throw new OrderBranchInvalidError();
      }
      if (!(await this.orders.patientBelongsTo(tx, clinicId, input.patientId))) {
        throw new OrderPatientInvalidError();
      }
      if (
        !(await this.orders.isEligibleVet(tx, input.requestingVetUserId, clinicId, clinicBranchId))
      ) {
        throw new RequestingVetInvalidError();
      }
      const precos = await this.orders.priceExams(tx, clinicId, input.examIds);
      const items: NewOrder['items'] = input.examIds.map((examId) => {
        const exame = precos.find((p) => p.examId === examId);
        if (!exame?.isActive) {
          throw new OrderExamInvalidError();
        }
        if (exame.price === null || exame.priceTableItemId === null) {
          throw new PriceNotFoundError();
        }
        return {
          examId,
          examName: exame.name,
          unitPrice: exame.price,
          priceTableItemId: exame.priceTableItemId,
        };
      });

      const pedido = await this.orders.create(tx, actor.tenantId, {
        clinicId,
        clinicBranchId,
        patientId: input.patientId,
        requestingVetUserId: input.requestingVetUserId,
        createdBy: actor.userId,
        processingLabUnitId: input.processingLabUnitId,
        priority: input.priority,
        clinicalHistory: input.clinicalHistory ?? null,
        requisitionToken: this.tokens.opaque(),
        items,
      });
      await this.outbox.publish(tx, actor.tenantId, {
        type: 'OrderRequested',
        aggregate: 'exam_order',
        aggregateId: pedido.id,
        payload: { orderId: pedido.id, processingLabUnitId: pedido.processingLabUnitId },
      });
      const { id: entityId, ...newData } = pedido;
      await this.audit.record(tx, this, { entityId, newData });
      return pedido;
    });
  }
}
