import { Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  RequestContext,
  type RequestActor,
  type RequestAuthorization,
  type RequestContextStore,
} from '../context/request-context.js';
import type { Transaction } from '../db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../ids/id-generator.js';
import { MUTATION_METADATA, type MutationSpec } from './mutation.decorator.js';

export interface AuditDetails {
  readonly entityId: string;
  /** Só ids e campos não pessoais; dado pessoal apenas cifrado (PLANEJAMENTO §4.1). */
  readonly oldData?: Record<string, unknown>;
  readonly newData?: Record<string, unknown>;
  readonly reason?: string;
  /** Só em assinatura e retificação (PLANEJAMENTO §6.5). */
  readonly credentialSnapshot?: Record<string, unknown>;
}

const INSERIR = `
  INSERT INTO audit_logs
    (tenant_id, id, entity_name, entity_id, action, actor_user_id, actor_membership_id,
     permission_used, granting_profiles, scope_used, credential_snapshot, reason,
     old_data, new_data, request_id, ip, user_agent)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`;

const json = (valor: unknown) => (valor === undefined ? null : JSON.stringify(valor));

/**
 * Grava a linha de auditoria da mutação na transação do caso de uso (CLAUDE.md §6.3):
 * se falhar, a mudança inteira é desfeita. Atribuição vem do contexto da requisição;
 * `occurred_at`, `seq` e o hash são do banco (trigger `audit_logs_chain`).
 */
@Injectable()
export class AuditService {
  constructor(
    private readonly context: RequestContext,
    private readonly reflector: Reflector,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
  ) {}

  async record(tx: Transaction, useCase: object, details: AuditDetails): Promise<void> {
    const spec = this.reflector.get<MutationSpec | undefined>(
      MUTATION_METADATA,
      useCase.constructor,
    );
    if (spec === undefined) {
      throw new Error(`${useCase.constructor.name} não é um caso de uso @Mutation`);
    }
    const ctx = this.context.current();
    const { actor, authorization } = ctx ?? {};
    if (ctx === undefined || actor === undefined || authorization === undefined) {
      throw new Error('auditoria sem ator ou sem decisão de autorização no contexto');
    }
    await this.inserir(tx, ctx, actor, {
      entity: spec.entity,
      action: spec.action,
      permission: authorization.permission,
      authorization,
      details,
    });
  }

  /**
   * Entrada do suporte e cada requisição dele no laboratório (RN-IDN-06), atribuídas à
   * concessão. Exige ator de suporte no contexto.
   */
  async recordSupportEvent(
    tx: Transaction,
    action: 'SUPPORT_ENTER' | 'SUPPORT_REQUEST',
  ): Promise<void> {
    const ctx = this.context.current();
    const actor = ctx?.actor;
    if (ctx === undefined || actor?.supportGrantId === undefined) {
      throw new Error('evento de suporte sem ator de suporte no contexto');
    }
    await this.inserir(tx, ctx, actor, {
      entity: 'support_access_grant',
      action,
      permission: ctx.authorization?.permission ?? null,
      authorization: ctx.authorization,
      details: { entityId: actor.supportGrantId },
    });
  }

  private async inserir(
    tx: Transaction,
    ctx: RequestContextStore,
    actor: RequestActor,
    linha: {
      entity: string;
      action: string;
      permission: string | null;
      authorization: RequestAuthorization | undefined;
      details: AuditDetails;
    },
  ): Promise<void> {
    const { details } = linha;
    // Suporte não tem perfil: a atribuição é a concessão (PLANEJAMENTO §6.2).
    const [perfis, escopo] =
      actor.supportGrantId === undefined
        ? [linha.authorization?.grantingProfiles ?? [], linha.authorization?.scopesUsed ?? null]
        : [[], [{ type: 'SUPPORT_GRANT', supportGrantId: actor.supportGrantId }]];
    await tx.query(INSERIR, [
      actor.tenantId,
      this.ids.next(),
      linha.entity,
      details.entityId,
      linha.action,
      actor.userId,
      actor.membershipId,
      linha.permission,
      json(perfis),
      json(escopo),
      json(details.credentialSnapshot),
      details.reason ?? null,
      json(details.oldData),
      json(details.newData),
      ctx.requestId,
      ctx.ip ?? null,
      ctx.userAgent ?? null,
    ]);
  }
}
