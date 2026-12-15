import { describe, expect, it } from 'vitest';
import {
  BILLING_BATCH_STATUSES,
  CUSTODY_EVENT_TYPES,
  ORDER_ITEM_STATUSES,
  ORDER_STATUSES,
  RANGE_STATUSES,
  SAMPLE_STATUSES,
} from './enums.js';

describe('enumerações que aparecem em laudo e auditoria (PLANEJAMENTO §3 e §8)', () => {
  it('status de classificação do resultado', () => {
    expect(RANGE_STATUSES).toEqual([
      'OK',
      'ABAIXO',
      'ACIMA',
      'CRITICO_BAIXO',
      'CRITICO_ALTO',
      'ALTERADO',
      'SEM_REFERENCIA',
      'NAO_APLICAVEL',
    ]);
  });

  it('status do pedido (§8.2)', () => {
    expect(ORDER_STATUSES).toEqual([
      'SOLICITADO',
      'AGUARDANDO_COLETA',
      'EM_ANALISE',
      'CONCLUIDO',
      'CANCELADO',
    ]);
  });

  it('status do item do pedido (§8.1)', () => {
    expect(ORDER_ITEM_STATUSES).toEqual([
      'PENDENTE',
      'EM_ANALISE',
      'AGUARDANDO_RECOLETA',
      'AGUARDANDO_LIBERACAO',
      'LIBERADO',
      'CANCELADO',
    ]);
  });

  it('status da amostra (§8.3)', () => {
    expect(SAMPLE_STATUSES).toEqual([
      'RECEBIDA',
      'EM_TRANSITO',
      'EM_PROCESSAMENTO',
      'REJEITADA',
      'DESCARTADA',
    ]);
  });

  it('eventos da cadeia de custódia (§3)', () => {
    expect(CUSTODY_EVENT_TYPES).toEqual([
      'RECEBIDA',
      'ENVIADA',
      'RECEBIDA_NA_UNIDADE',
      'ALIQUOTADA',
      'REJEITADA',
      'DESCARTADA',
    ]);
  });

  it('status do lote de faturamento (§8.4)', () => {
    expect(BILLING_BATCH_STATUSES).toEqual(['DRAFT', 'CLOSED', 'VOID']);
  });
});
